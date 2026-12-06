#!/usr/bin/env python3
"""
COD / prepaid unit economics calculator.

Rebuilt to the contract described in the ecuador-product-research SKILL.md.

Key idea: under cash-on-delivery you pay for every INCOMING order (that is where
ad spend goes) but you only collect on orders that are confirmed AND delivered.
Break-even CPA must therefore be expressed per incoming order, not per delivered
order, or you will overstate what you can afford to pay.

Usage:
  python3 unit_economics.py --mix "1:29.90:60,2:44.90:25,3:59.90:15" \
    --cost 7.00 --shipping 5.00 --cod-fee 1.00 --failed-cost 4.00 \
    --confirmation-rate 60 --delivery-rate 70 --cpa 5.00

Prepaid market: leave the two rates at their 100 default and pass --payment-fee-pct.

Scenario comparison: pass --scenarios scenarios.json to run several named
scenarios side by side instead of a single report. Each scenario is a JSON
object whose keys mirror the CLI flags (mix, cost, shipping, cod_fee,
failed_cost, confirmation_rate, delivery_rate, payment_fee_pct, cpa, name).
Any field a scenario omits falls back to the corresponding --flag on the
command line (or that flag's default). Example scenarios.json:

  [
    {"name": "Base case", "cpa": 5.00},
    {"name": "Weak confirmation", "confirmation_rate": 45, "cpa": 5.00},
    {"name": "Aggressive bidding", "cpa": 7.50}
  ]

  python3 unit_economics.py --mix "1:29.90:60,2:44.90:25,3:59.90:15" \
    --cost 7.00 --shipping 5.00 --cod-fee 1.00 --failed-cost 4.00 \
    --confirmation-rate 60 --delivery-rate 70 \
    --scenarios scenarios.json
"""

import argparse
import json
import sys

BASE = 100.0  # everything is modelled per 100 incoming orders

SCENARIO_FIELDS = (
    "mix", "cost", "shipping", "cod_fee", "failed_cost",
    "confirmation_rate", "delivery_rate", "payment_fee_pct", "cpa",
)


def parse_mix(raw):
    """Parse 'qty:price:share,qty:price:share' into a list of tiers."""
    tiers = []
    for chunk in raw.split(","):
        chunk = chunk.strip()
        if not chunk:
            continue
        parts = chunk.split(":")
        if len(parts) != 3:
            sys.exit(f"Bad --mix entry '{chunk}' (expected qty:price:share)")
        try:
            qty, price, share = int(parts[0]), float(parts[1]), float(parts[2])
        except ValueError:
            sys.exit(f"Bad numbers in --mix entry '{chunk}'")
        tiers.append({"qty": qty, "price": price, "share": share})

    total_share = sum(t["share"] for t in tiers)
    if total_share <= 0:
        sys.exit("--mix shares sum to zero")
    if abs(total_share - 100.0) > 0.01:
        print(f"  ! mix shares sum to {total_share:.1f}%, normalising to 100%\n")
        for t in tiers:
            t["share"] = t["share"] * 100.0 / total_share
    return tiers


def money(x):
    return f"{x:>10,.2f}"


def compute(a):
    """Run the model for one parameter set and return the raw numbers."""
    tiers = parse_mix(a.mix)

    aov = sum(t["share"] / 100.0 * t["price"] for t in tiers)
    pieces = sum(t["share"] / 100.0 * t["qty"] for t in tiers)
    cogs_per_order = pieces * a.cost

    conf = a.confirmation_rate / 100.0
    deliv = a.delivery_rate / 100.0

    confirmed = BASE * conf
    delivered = confirmed * deliv
    failed = confirmed - delivered
    unconfirmed = BASE - confirmed
    collection_rate = delivered / BASE

    revenue = delivered * aov
    payment_fees = revenue * (a.payment_fee_pct / 100.0)
    cogs = delivered * cogs_per_order
    shipping = delivered * a.shipping
    cod_fees = delivered * a.cod_fee
    failed_costs = failed * a.failed_cost
    ad_spend = BASE * a.cpa

    gross = revenue - payment_fees - cogs - shipping - cod_fees - failed_costs
    net = gross - ad_spend

    contribution_per_incoming = gross / BASE
    contribution_per_delivered = gross / delivered if delivered else 0.0
    breakeven_cpa = contribution_per_incoming

    naive_gross = BASE * (aov - cogs_per_order - a.shipping - a.cod_fee)
    naive_cpa = naive_gross / BASE

    return {
        "tiers": tiers, "aov": aov, "pieces": pieces,
        "cogs_per_order": cogs_per_order,
        "confirmed": confirmed, "delivered": delivered, "failed": failed,
        "unconfirmed": unconfirmed, "collection_rate": collection_rate,
        "revenue": revenue, "payment_fees": payment_fees, "cogs": cogs,
        "shipping": shipping, "cod_fees": cod_fees, "failed_costs": failed_costs,
        "ad_spend": ad_spend, "gross": gross, "net": net,
        "contribution_per_incoming": contribution_per_incoming,
        "contribution_per_delivered": contribution_per_delivered,
        "breakeven_cpa": breakeven_cpa, "naive_cpa": naive_cpa,
    }


def print_report(a, r):
    print("=" * 62)
    print("  COLLECTION FUNNEL  (per 100 incoming orders)")
    print("=" * 62)
    print(f"  Incoming orders                     {BASE:>10,.1f}")
    print(f"  Confirmed        @ {a.confirmation_rate:>5.1f}%          {r['confirmed']:>10,.1f}")
    print(f"  Delivered        @ {a.delivery_rate:>5.1f}%          {r['delivered']:>10,.1f}")
    print(f"  Failed delivery                     {r['failed']:>10,.1f}")
    print(f"  Never confirmed                     {r['unconfirmed']:>10,.1f}")
    print(f"  --> collection rate                 {r['collection_rate']*100:>9,.1f}%")

    print()
    print("=" * 62)
    print("  ORDER SHAPE")
    print("=" * 62)
    for t in r["tiers"]:
        print(f"  {t['qty']}x @ {t['price']:.2f}   {t['share']:>5.1f}% of orders")
    print(f"  Weighted AOV                      {money(r['aov'])}")
    print(f"  Weighted pieces / order             {r['pieces']:>10,.2f}")
    print(f"  COGS / order                      {money(r['cogs_per_order'])}")

    print()
    print("=" * 62)
    print("  P&L  (per 100 incoming orders)")
    print("=" * 62)
    print(f"  Revenue (delivered only)          {money(r['revenue'])}")
    if r["payment_fees"]:
        print(f"  Payment fees ({a.payment_fee_pct:.1f}%)          {money(-r['payment_fees'])}")
    print(f"  COGS                              {money(-r['cogs'])}")
    print(f"  Shipping (delivered)              {money(-r['shipping'])}")
    print(f"  COD fees                          {money(-r['cod_fees'])}")
    print(f"  Failed-delivery cost              {money(-r['failed_costs'])}")
    print(f"  {'-'*58}")
    print(f"  Gross contribution                {money(r['gross'])}")
    print(f"  Ad spend @ CPA {a.cpa:.2f}             {money(-r['ad_spend'])}")
    print(f"  {'-'*58}")
    print(f"  NET                               {money(r['net'])}")

    print()
    print("=" * 62)
    print("  THE NUMBERS THAT MATTER")
    print("=" * 62)
    print(f"  Contribution / INCOMING order     {money(r['contribution_per_incoming'])}")
    print(f"  Contribution / delivered order    {money(r['contribution_per_delivered'])}")
    print(f"  >> BREAK-EVEN CPA (per incoming)  {money(r['breakeven_cpa'])}")
    headroom = r["breakeven_cpa"] - a.cpa
    verdict = "PROFITABLE" if headroom > 0 else "LOSING MONEY"
    print(f"  At CPA {a.cpa:.2f}: headroom {headroom:+.2f}  -> {verdict}")
    if r["breakeven_cpa"] > 0:
        print(f"  Target CPA for 30% margin on gross  {money(r['breakeven_cpa']*0.7)}")

    print()
    print("=" * 62)
    print("  IF YOU HAD USED PREPAID MATH (100% collection)")
    print("=" * 62)
    print(f"  Naive break-even CPA              {money(r['naive_cpa'])}")
    if r["naive_cpa"] and r["breakeven_cpa"]:
        print(f"  Overstatement                       {r['naive_cpa']/r['breakeven_cpa']:>9,.2f}x")
    print(f"  You would have bid {r['naive_cpa'] - r['breakeven_cpa']:.2f} too high per order.")
    print()


def run(a):
    r = compute(a)
    print_report(a, r)


def load_scenarios(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, json.JSONDecodeError) as e:
        sys.exit(f"Could not read --scenarios file '{path}': {e}")
    if not isinstance(data, list) or not data:
        sys.exit("--scenarios file must contain a non-empty JSON array of scenario objects")
    for i, s in enumerate(data):
        if not isinstance(s, dict):
            sys.exit(f"--scenarios entry {i} is not a JSON object")
        unknown = set(s.keys()) - set(SCENARIO_FIELDS) - {"name"}
        if unknown:
            sys.exit(f"--scenarios entry {i} has unknown field(s): {', '.join(sorted(unknown))}")
    return data


def scenario_namespace(base_a, overrides):
    ns = argparse.Namespace(**vars(base_a))
    for field in SCENARIO_FIELDS:
        if field in overrides:
            setattr(ns, field, overrides[field])
    return ns


def compare(a, scenarios):
    if not a.mix or a.cost is None:
        missing = [f for f, v in (("--mix", a.mix), ("--cost", a.cost)) if not v and v != 0]
        sys.exit(
            f"{', '.join(missing)} must be given on the command line as the default "
            f"for any scenario that doesn't override them"
        )

    rows = []
    for i, overrides in enumerate(scenarios):
        name = overrides.get("name", f"Scenario {i + 1}")
        ns = scenario_namespace(a, overrides)
        r = compute(ns)
        headroom = r["breakeven_cpa"] - ns.cpa
        rows.append({
            "name": name, "aov": r["aov"], "cpa": ns.cpa,
            "breakeven_cpa": r["breakeven_cpa"], "headroom": headroom,
            "net_per_100": r["net"], "collection_rate": r["collection_rate"],
            "verdict": "PROFITABLE" if headroom > 0 else "LOSING MONEY",
        })

    name_w = max(len("Scenario"), max(len(r["name"]) for r in rows))

    print("=" * (name_w + 78))
    print("  SCENARIO COMPARISON  (per 100 incoming orders)")
    print("=" * (name_w + 78))
    header = (
        f"  {'Scenario':<{name_w}}  {'AOV':>8}  {'Collect%':>9}  {'CPA':>8}  "
        f"{'B/E CPA':>9}  {'Headroom':>9}  {'Net/100':>11}  Verdict"
    )
    print(header)
    print("  " + "-" * (len(header) - 2))
    for r in rows:
        print(
            f"  {r['name']:<{name_w}}  {r['aov']:>8,.2f}  {r['collection_rate']*100:>8,.1f}%  "
            f"{r['cpa']:>8,.2f}  {r['breakeven_cpa']:>9,.2f}  {r['headroom']:>+9,.2f}  "
            f"{r['net_per_100']:>11,.2f}  {r['verdict']}"
        )
    print()

    best = max(rows, key=lambda r: r["net_per_100"])
    print(f"  Best NET per 100 incoming orders: {best['name']} ({best['net_per_100']:.2f})")
    print()


def main():
    p = argparse.ArgumentParser(description="COD / prepaid unit economics")
    p.add_argument("--mix", default=None,
                   help='"qty:price:share,..."  e.g. "1:29.90:60,2:44.90:25". '
                        'Required unless every --scenarios entry sets its own mix.')
    p.add_argument("--cost", type=float, default=None,
                   help="landed cost per unit. Required unless every --scenarios "
                        "entry sets its own cost.")
    p.add_argument("--shipping", type=float, default=0.0, help="per delivered order")
    p.add_argument("--cod-fee", type=float, default=0.0, help="per delivered order")
    p.add_argument("--failed-cost", type=float, default=0.0,
                   help="outbound + return legs on a failed delivery")
    p.add_argument("--confirmation-rate", type=float, default=100.0)
    p.add_argument("--delivery-rate", type=float, default=100.0)
    p.add_argument("--payment-fee-pct", type=float, default=0.0,
                   help="prepaid gateway fee as %% of revenue")
    p.add_argument("--cpa", type=float, default=0.0, help="actual/assumed CPA per incoming order")
    p.add_argument("--scenarios", metavar="FILE", default=None,
                   help="JSON file with a list of scenario overrides to compare "
                        "side by side instead of printing a single report")
    a = p.parse_args()

    for name, val in (("confirmation-rate", a.confirmation_rate),
                      ("delivery-rate", a.delivery_rate)):
        if not 0 < val <= 100:
            sys.exit(f"--{name} must be between 0 and 100")

    if a.scenarios:
        scenarios = load_scenarios(a.scenarios)
        compare(a, scenarios)
    else:
        if not a.mix:
            sys.exit("--mix is required")
        if a.cost is None:
            sys.exit("--cost is required")
        run(a)


if __name__ == "__main__":
    main()
