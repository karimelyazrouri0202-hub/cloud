'use client';

import {
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  Check,
  ChevronDown,
  CircleQuestionMark,
  Clapperboard,
  Columns2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  GalleryHorizontal,
  GripVertical,
  Images,
  LayoutGrid,
  ListOrdered,
  Megaphone,
  MessageSquareQuote,
  Monitor,
  MoveHorizontal,
  Plus,
  RotateCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Timer,
  Trash,
  Type,
  Undo2,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { PageHeader } from '@/components/admin/ui';
import { Spinner } from '@/components/submit-button';
import { Alert, Button, buttonClass } from '@/components/ui';
import type { ContentLocale, LocalizedText } from '@/db/schema';
import { contentLocales, isDialect } from '@/i18n/config';
import { HOME_LIMITS, newSection, SECTION_TYPES, sectionAnchor, type HomeSection, type HomeSettings, type SectionType } from '@/lib/home';
import { cn } from '@/lib/utils';
import {ICON_BUTTON, moveItem, moveTo, TextLanguage, useMounted } from '../products/page-editor';
import { publishHomeAction, saveHomeDraftAction, type HomeResult } from './actions';
import { SECTION_LABELS, TAB_ORDER } from './labels';
import { AnnouncementForm, LINK_LIST_ID, SectionForm } from './section-forms';
import type { HomeProduct, PreviewMarket, ReadyTexts } from './types';
import { useT } from '@/i18n/admin/client';
import type { T } from '@/i18n/admin/translate';
import { adminDateLocale } from '@/i18n/admin/config';
import { msg } from '@/i18n/admin/msg';
import { tabName } from '@/i18n/admin/names';

const ICONS: Record<SectionType, LucideIcon> = {
  hero: Sparkles,
  slideshow: GalleryHorizontal,
  trust: ShieldCheck,
  products: LayoutGrid,
  imageText: Columns2,
  banners: Images,
  features: BadgeCheck,
  reviews: MessageSquareQuote,
  faq: CircleQuestionMark,
  video: Clapperboard,
  marquee: MoveHorizontal,
  text: Type,
  countdown: Timer,
  steps: ListOrdered,
};

/** Id of the announcement bar among the parts that open: the sections use their own ids. */
const ANNOUNCEMENT = 'announcement';
/** Width of the page in the computer preview, shrunk to fit; the phone one is shown at its real size. */
const DESKTOP_WIDTH = 1280;
const PHONE_WIDTH = 390;
/** Time without typing before the preview is updated. */
const DRAFT_DELAY = 600;
/** Changes closer than this are undone together, so that one undo does not remove a single letter. */
const UNDO_GROUP = 1500;

type Mode = 'live' | 'draft';
type Device = 'desktop' | 'phone';

const OFFLINE = msg('تعذر الاتصال بالخادم. تحقق من الإنترنت وأعد المحاولة.');

/** Short id of a new section: unique on the page, and readable in its anchor (#s-…). */
const newId = () => `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 6)}`;

/** The store's home page in the preview: the published one, or the editor's changes ('draft', admins only). */
function previewUrl(market: PreviewMarket | undefined, mode: Mode, n = 0) {
  const query = new URLSearchParams({ preview: mode });
  if (market) query.set('m', market.country);
  if (n) query.set('v', String(n));
  return `/${market?.locale ?? 'ar'}?${query}`;
}

/** Counts of the editor's lists («صورة واحدة», «صورتان», «3 صور», «11 صورة»): Arabic keys of the panel's translations. */
const COUNTS = {
  images: msg('{n, plural, one {صورة واحدة} two {صورتان} few {# صور} many {# صورة} other {# صورة}}'),
  cards: msg('{n, plural, one {بطاقة واحدة} two {بطاقتان} few {# بطاقات} many {# بطاقة} other {# بطاقة}}'),
  products: msg('{n, plural, one {منتج واحد} two {منتجان} few {# منتجات} many {# منتجاً} other {# منتج}}'),
  reviews: msg('{n, plural, one {رأي واحد} two {رأيان} few {# آراء} many {# رأياً} other {# رأي}}'),
  questions: msg('{n, plural, one {سؤال واحد} two {سؤالان} few {# أسئلة} many {# سؤالاً} other {# سؤال}}'),
  videos: msg('{n, plural, one {فيديو واحد} two {فيديوهان} few {# فيديوهات} many {# فيديو} other {# فيديو}}'),
  messages: msg('{n, plural, one {رسالة واحدة} two {رسالتان} few {# رسائل} many {# رسالة} other {# رسالة}}'),
} as const;

/** The Arabic text, else the first one written. */
const firstText = (text: LocalizedText) => text.ar?.trim() || Object.values(text).find((value) => value?.trim())?.trim() || '';


/**
 * What the row of a section says about it: a short summary, or why customers do not see it. `now` is 0 until the
 * page runs in the browser, whose clock and time zone decide whether a countdown has ended.
 */
function describe(t: T, section: HomeSection, ready: ReadyTexts, now: number): { text: string; problem?: string } {
  switch (section.type) {
    case 'hero':
      return { text: firstText(section.title) || ready.title };
    case 'slideshow': {
      const n = section.slides.filter((slide) => slide.image).length;
      return n ? { text: t(COUNTS.images, { n: n }) } : { text: '', problem: t('أضف صورة') };
    }
    case 'trust':
      return { text: section.items.length ? t(COUNTS.cards, { n: section.items.length }) : t('البطاقات الجاهزة') };
    case 'products': {
      const n = section.products.length;
      return { text: `${n ? t('{n} من اختيارك', { n: t(COUNTS.products, { n: n }) }) : t('كل المنتجات')}${section.layout === 'carousel' ? t(' · صف متحرك') : ''}` };
    }
    case 'imageText':
      return section.image ? { text: firstText(section.title) } : { text: '', problem: t('أضف الصورة') };
    case 'banners': {
      const n = section.items.filter((item) => item.image).length;
      return n ? { text: t(COUNTS.images, { n: n }) } : { text: '', problem: t('أضف صورة') };
    }
    case 'features':
      return section.items.length ? { text: firstText(section.title) || t(COUNTS.cards, { n: section.items.length }) } : { text: '', problem: t('أضف بطاقة') };
    case 'reviews':
      return section.items.length ? { text: t(COUNTS.reviews, { n: section.items.length }) } : { text: '', problem: t('أضف رأياً') };
    case 'faq':
      return { text: section.items.length ? t(COUNTS.questions, { n: section.items.length }) : t('الأسئلة الجاهزة') };
    case 'video':
      return section.videos.length ? { text: t(COUNTS.videos, { n: section.videos.length }) } : { text: '', problem: t('أضف فيديو') };
    case 'marquee':
      return { text: firstText(section.text).split('\n')[0] || t('جمل الشريط العلوي الجاهزة') };
    case 'text':
      return { text: firstText(section.title) || ready.ctaTitle };
    case 'countdown': {
      if (!section.ends) return { text: '', problem: t('اختر وقت النهاية') };
      if (!now) return { text: '' };
      return Date.parse(section.ends) <= now ? { text: '', problem: t('انتهى وقت العرض') } : { text: t('ينتهي في {format}', { format: new Intl.DateTimeFormat(adminDateLocale(t.locale), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(section.ends)) }) };
    }
    case 'steps':
      return { text: firstText(section.title) || ready.steps };
  }
}

/** Scrolls a preview page to a section (or to the top for the announcement bar), under the store's sticky header. */
function scrollPreview(frame: HTMLIFrameElement | null, id: string, behavior: ScrollBehavior) {
  try {
    const win = frame?.contentWindow;
    const element = frame?.contentDocument?.getElementById(id === ANNOUNCEMENT ? 'announcement' : sectionAnchor(id));
    if (!win || !element) return false;
    const header = id === ANNOUNCEMENT ? 0 : (frame.contentDocument?.querySelector('header')?.offsetHeight ?? 0);
    win.scrollTo({ top: Math.max(0, element.getBoundingClientRect().top + win.scrollY - header), behavior });
    element.animate?.(
      [{ boxShadow: 'inset 0 0 0 3px rgb(37 99 235 / 0.9)' }, { boxShadow: 'inset 0 0 0 3px rgb(37 99 235 / 0)' }],
      { duration: 1800, easing: 'ease-in' },
    );
    return true;
  } catch {
    return false;
  }
}

/** Card in the list of parts: its header opens it, its body holds its settings. */
function Row({
  id,
  icon: Icon,
  name,
  info,
  warn,
  off,
  open,
  dragging,
  onToggle,
  onDrag,
  actions,
  children,
}: {
  id: string;
  icon: LucideIcon;
  name: string;
  info: string;
  warn: boolean;
  off: boolean;
  open: boolean;
  dragging?: boolean;
  onToggle: () => void;
  onDrag?: (e: ReactPointerEvent) => void;
  actions: ReactNode;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <li
      id={`edit-${id}`}
      data-section={onDrag ? id : undefined}
      className={cn(
        'scroll-mt-14 rounded-xl border bg-white',
        dragging ? 'relative z-10 border-brand-400 shadow-lg ring-2 ring-brand-100' : open ? 'border-brand-300 ring-1 ring-brand-200' : 'border-zinc-200',
      )}
    >
      <div className="flex items-center gap-1 p-1.5">
        {onDrag ? (
          <span
            aria-hidden
            title={t('اسحب لتغيير المكان')}
            onPointerDown={onDrag}
            className="grid size-8 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 active:cursor-grabbing"
          >
            <GripVertical className="size-4" />
          </span>
        ) : null}
        <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-1 ps-1 text-start">
          <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', off ? 'bg-zinc-100 text-zinc-400' : 'bg-brand-50 text-brand-700')}>
            <Icon className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className={cn('block truncate text-sm font-medium', off ? 'text-zinc-400' : 'text-zinc-900')}>{name}</span>
            <span className={cn('block truncate text-xs', warn ? 'text-amber-700' : 'text-zinc-500')}>{info}</span>
          </span>
          <ChevronDown className={cn('size-4 shrink-0 text-zinc-400 transition', open && 'rotate-180')} />
        </button>
        {actions}
      </div>
      {open ? <div className="space-y-4 border-t border-zinc-100 p-4">{children}</div> : null}
    </li>
  );
}

/**
 * Editor of the home page and of the announcement bar, beside a live preview of the store. Every change is saved
 * as a draft that only the preview shows; «نشر» shows it to customers.
 */
export function HomeEditor({
  initial,
  published,
  fromDraft,
  languages,
  products,
  markets,
  ready,
  whatsapp,
}: {
  /** Where the editor starts: the draft of the last visit, or the published page. */
  initial: HomeSettings;
  published: HomeSettings;
  fromDraft: boolean;
  languages: ContentLocale[];
  products: HomeProduct[];
  markets: PreviewMarket[];
  ready: ReadyTexts;
  whatsapp: string;
}) {
  const t = useT();
  const mounted = useMounted();

  /* ── Settings, with undo ── */
  const [home, setHome] = useState(initial);
  const latest = useRef(initial);
  const history = useRef<HomeSettings[]>([]);
  const lastChange = useRef(0);
  const [canUndo, setCanUndo] = useState(false);

  /** Applies an update to the latest settings (an upload can end after other changes). */
  function change(update: (prev: HomeSettings) => HomeSettings) {
    const prev = latest.current;
    const next = update(prev);
    if (next === prev) return;
    const now = Date.now();
    if (now - lastChange.current > UNDO_GROUP) {
      history.current = [...history.current.slice(-49), prev];
      setCanUndo(true);
    }
    lastChange.current = now;
    latest.current = next;
    setHome(next);
  }

  function undo() {
    const previous = history.current.pop();
    if (!previous) return;
    latest.current = previous;
    lastChange.current = 0;
    setHome(previous);
    setCanUndo(history.current.length > 0);
  }

  const changeSection = (id: string) => (update: (section: HomeSection) => HomeSection) =>
    change((prev) => ({ ...prev, sections: prev.sections.map((section) => (section.id === id ? update(section) : section)) }));

  /* ── Draft, publishing ── */
  const json = useMemo(() => JSON.stringify(home), [home]);
  const [publishedJson, setPublishedJson] = useState(() => JSON.stringify(published));
  const dirty = json !== publishedJson;
  const savedJson = useRef(json);
  const pendingSaves = useRef(0);
  const [saving, setSaving] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  /* ── Preview ── */
  const [market, setMarket] = useState<PreviewMarket | undefined>(markets[0]);
  const [mode, setMode] = useState<Mode>(fromDraft ? 'draft' : 'live');
  const [device, setDevice] = useState<Device>('desktop');
  const target = useRef({ market: markets[0], mode: (fromDraft ? 'draft' : 'live') as Mode });
  const loads = useRef(0);
  // Two frames: the next version loads in the hidden one, which is shown once loaded, at the same scroll position.
  const [frames, setFrames] = useState(() => ({ src: [previewUrl(markets[0], fromDraft ? 'draft' : 'live'), ''], shown: 0 }));
  const [waiting, setWaiting] = useState(false);
  const frameA = useRef<HTMLIFrameElement>(null);
  const frameB = useRef<HTMLIFrameElement>(null);
  const frameRefs = [frameA, frameB];
  /** Section to show once the next version is loaded (a new section is not on the page before). */
  const focusAfterLoad = useRef<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  /* ── Parts that open ── */
  const [open, setOpen] = useState<string | null>(null);
  const [tabs, setTabs] = useState(languages);
  const [tab, setTab] = useState<ContentLocale>('ar');
  const addable = contentLocales.filter((code) => !tabs.includes(code));
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const stopDragging = useRef<(() => void) | null>(null);

  function reload(changes: Partial<typeof target.current> = {}) {
    target.current = { ...target.current, ...changes };
    const url = previewUrl(target.current.market, target.current.mode, ++loads.current);
    setFrames((f) => ({ ...f, src: f.shown === 0 ? [f.src[0], url] : [url, f.src[1]] }));
    setWaiting(true);
  }

  function onFrameLoad(i: number) {
    if (i === frames.shown || !frames.src[i]) return;
    const next = frameRefs[i].current;
    const focus = focusAfterLoad.current;
    if (!(focus && scrollPreview(next, focus, 'instant'))) {
      try {
        const y = frameRefs[frames.shown].current?.contentWindow?.scrollY ?? 0;
        next?.contentWindow?.scrollTo({ top: y, behavior: 'instant' });
      } catch {
        // Not a page of the store (error page): nothing to keep.
      }
    }
    if (focus) focusAfterLoad.current = null;
    setFrames((f) => ({ ...f, shown: i }));
    setWaiting(false);
  }

  const saveDraft = useEffectEvent(async (value: string) => {
    pendingSaves.current += 1;
    setSaving(true);
    const result = await saveHomeDraftAction(value).catch((): HomeResult => ({ ok: false, error: t(OFFLINE) }));
    pendingSaves.current -= 1;
    setSaving(pendingSaves.current > 0);
    if (!result.ok) {
      setDraftError(result.error);
      return;
    }
    setDraftError(null);
    savedJson.current = value;
    setMode('draft');
    reload({ mode: 'draft' });
  });

  useEffect(() => {
    if (json === savedJson.current) return;
    const timer = setTimeout(() => saveDraft(json), DRAFT_DELAY);
    return () => clearTimeout(timer);
  }, [json]);

  // Leaving: a change typed in the last instant is still sent; closing the tab first asks.
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (JSON.stringify(latest.current) === savedJson.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      const value = JSON.stringify(latest.current);
      if (value !== savedJson.current) void saveHomeDraftAction(value);
    };
  }, []);

  async function publish() {
    const value = json;
    setPublishing(true);
    setNotice(null);
    const result = await publishHomeAction(value).catch((): HomeResult => ({ ok: false, error: t(OFFLINE) }));
    setPublishing(false);
    if (!result.ok) {
      setNotice({ tone: 'error', text: result.error });
      if (result.section) openPart(result.section);
      return;
    }
    setPublishedJson(value);
    savedJson.current = value;
    setMode('draft');
    reload({ mode: 'draft' });
    setNotice({ tone: 'success', text: t('تم النشر: الزبائن يرون الصفحة الجديدة الآن.') });
  }

  function discard() {
    const restored = JSON.parse(publishedJson) as HomeSettings;
    change(() => restored);
    setOpen(null);
  }

  /* ── Preview size ── */
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  /* ── Opening parts, from the list or by a click in the preview ── */
  function openPart(id: string) {
    setOpen(id);
    requestAnimationFrame(() => document.getElementById(`edit-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  function toggle(id: string) {
    const next = open === id ? null : id;
    setOpen(next);
    if (next) scrollPreview(frameRefs[frames.shown].current, next, 'smooth');
  }

  const onPreviewMessage = useEffectEvent((event: MessageEvent) => {
    if (event.origin !== window.location.origin || !frameRefs.some((ref) => ref.current && ref.current.contentWindow === event.source)) return;
    const data = event.data as { type?: unknown; section?: unknown } | null;
    if (data?.type !== 'store-preview:select' || typeof data.section !== 'string') return;
    const id = data.section;
    if (id === ANNOUNCEMENT || latest.current.sections.some((section) => section.id === id)) openPart(id);
  });

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.code !== 'KeyZ' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
    if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    event.preventDefault();
    undo();
  });

  useEffect(() => {
    const message = (event: MessageEvent) => onPreviewMessage(event);
    const key = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('message', message);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('message', message);
      window.removeEventListener('keydown', key);
      stopDragging.current?.();
    };
  }, []);

  /* ── Sections ── */
  function moveSection(id: string, index: number) {
    change((prev) => {
      const section = prev.sections.find((s) => s.id === id);
      const sections = section ? moveTo(prev.sections, section, index) : prev.sections;
      return sections === prev.sections ? prev : { ...prev, sections };
    });
  }

  // Dragging follows the pointer over the whole window, with the mouse or a finger.
  const startDragging = (id: string) => (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setOpen(null);
    setDragging(id);
    const follow = (event: PointerEvent) => {
      const others = [...(list.current?.querySelectorAll<HTMLElement>('[data-section]') ?? [])].filter((row) => row.dataset.section !== id);
      const above = others.filter((row) => {
        const rect = row.getBoundingClientRect();
        return rect.top + rect.height / 2 < event.clientY;
      });
      moveSection(id, above.length);
    };
    const stop = () => {
      setDragging(null);
      window.removeEventListener('pointermove', follow);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      stopDragging.current = null;
    };
    window.addEventListener('pointermove', follow);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    stopDragging.current = stop;
  };

  function addSection(type: SectionType) {
    const id = newId();
    change((prev) => (prev.sections.length >= HOME_LIMITS.sections ? prev : { ...prev, sections: [...prev.sections, newSection(type, id)] }));
    dialog.current?.close();
    focusAfterLoad.current = id;
    openPart(id);
  }

  function duplicate(id: string) {
    const copyId = newId();
    change((prev) => {
      const i = prev.sections.findIndex((section) => section.id === id);
      if (i < 0 || prev.sections.length >= HOME_LIMITS.sections) return prev;
      const copy = { ...structuredClone(prev.sections[i]), id: copyId };
      return { ...prev, sections: [...prev.sections.slice(0, i + 1), copy, ...prev.sections.slice(i + 1)] };
    });
    focusAfterLoad.current = copyId;
    openPart(copyId);
  }

  function remove(id: string) {
    change((prev) => ({ ...prev, sections: prev.sections.filter((section) => section.id !== id) }));
    setOpen(null);
  }

  /* ── Rendering ── */
  const now = mounted ? Date.now() : 0;
  const { announcement, sections } = home;
  const desktop = device === 'desktop';
  const scale = desktop && size.width ? Math.min(1, size.width / DESKTOP_WIDTH) : 1;
  const frameStyle: CSSProperties = desktop
    ? {
        width: DESKTOP_WIDTH,
        height: size.height / scale,
        left: Math.max(0, (size.width - DESKTOP_WIDTH * scale) / 2),
        top: 0,
        transform: scale < 1 ? `scale(${scale})` : undefined,
      }
    : { width: PHONE_WIDTH, height: Math.max(0, size.height - 32), left: Math.max(0, (size.width - PHONE_WIDTH) / 2), top: 16 };
  const modeInfo =
    announcement.mode === 'marquee' ? t(' · متحرك') : announcement.mode === 'rotate' && announcement.messages.length !== 1 ? t(' · تتبدّل') : '';
  const announcementInfo = !announcement.enabled
    ? t('مخفي عن الزبائن')
    : `${announcement.messages.length === 0 ? t('النص الجاهز المترجم') : t(COUNTS.messages, { n: announcement.messages.length })}${modeInfo}`;

  const languageTabs = (
    <div className="flex items-center gap-2">
      {/* One row that scrolls sideways: a store in many countries has many languages. */}
      <div role="tablist" aria-label={t('لغة النصوص')} className="flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-xl bg-zinc-200/60 p-1 text-sm [scrollbar-width:thin]">
        {tabs.map((locale) => (
          <button
            key={locale}
            type="button"
            role="tab"
            aria-selected={tab === locale}
            onClick={() => setTab(locale)}
            className={cn(
              'shrink-0 rounded-lg px-3 py-1 font-medium whitespace-nowrap transition',
              tab === locale ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800',
            )}
          >
            {tabName(t, locale)}
          </button>
        ))}
      </div>
      {addable.length > 0 ? (
        <select
          aria-label={t('إضافة لغة أو لهجة')}
          value=""
          onChange={(e) => {
            const locale = contentLocales.find((code) => code === e.target.value);
            if (!locale) return;
            setTabs((current) => TAB_ORDER.filter((code) => code === locale || current.includes(code)));
            setTab(locale);
          }}
          className="h-9 w-24 shrink-0 rounded-xl border border-zinc-300 bg-white px-2 text-sm text-zinc-700 focus:border-brand-600 focus:outline-none"
        >
          <option value="">{t('+ لغة')}</option>
          {addable.some(isDialect) ? (
            <optgroup label={t('لهجات عربية')}>
              {addable.filter(isDialect).map((code) => (
                <option key={code} value={code}>
                  {tabName(t, code)}
                </option>
              ))}
            </optgroup>
          ) : null}
          <optgroup label={t('لغات')}>
            {addable
              .filter((code) => !isDialect(code))
              .map((code) => (
                <option key={code} value={code}>
                  {tabName(t, code)}
                </option>
              ))}
          </optgroup>
        </select>
      ) : null}
    </div>
  );

  return (
    // The panel's scroll box is 100dvh − 1rem high, less the page's padding (2 × 2rem): the editor fills it exactly.
    <div className="flex flex-col lg:h-[calc(100dvh-5rem)]">
      <PageHeader
        title={t('الصفحة الرئيسية')}
        description={t('رتّب أقسام الصفحة وعدّلها، والشريط العلوي فوق كل الصفحات. تغييراتك تظهر في المعاينة فوراً، ويراها الزبائن بعد «نشر».')}
        actions={
          <>
            <span className="flex items-center gap-1.5 text-sm">
              {dirty ? (
                <>
                  <span className="size-2 rounded-full bg-amber-500" />
                  <span className="text-amber-800">{t('تغييرات غير منشورة')}</span>
                </>
              ) : (
                <>
                  <Check className="size-4 text-emerald-600" />
                  <span className="text-emerald-700">{t('منشورة')}</span>
                </>
              )}
            </span>
            <Button variant="outline" size="sm" disabled={!canUndo} onClick={undo} title={t('تراجع (Ctrl+Z)')}>
              <Undo2 className="size-4" />
              {t('تراجع')}
            </Button>
            {dirty ? (
              <Button variant="ghost" size="sm" onClick={discard} title={t('الرجوع إلى الصفحة المنشورة')}>
                {t('إلغاء التغييرات')}
              </Button>
            ) : null}
            <a href={`/${market?.locale ?? 'ar'}`} target="_blank" rel="noopener" className={buttonClass('outline', 'sm')}>
              <ExternalLink className="size-4" />
              {t('المتجر')}
            </a>
            <Button size="sm" disabled={!dirty || publishing} onClick={publish}>
              {publishing ? <Spinner /> : null}
              {t('نشر')}
            </Button>
          </>
        }
      />

      {notice && (notice.tone === 'error' || !dirty) ? (
        <Alert tone={notice.tone} className="mb-4 flex items-start justify-between gap-3">
          <span>{notice.text}</span>
          <button type="button" aria-label={t('إغلاق')} onClick={() => setNotice(null)} className="shrink-0 opacity-60 hover:opacity-100">
            <X className="size-4" />
          </button>
        </Alert>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col gap-6 lg:flex-row">
        {/* Settings */}
        <TextLanguage.Provider value={tab}>
          <div className="space-y-3 lg:w-[26rem] lg:shrink-0 lg:overflow-y-auto lg:px-1 lg:pb-8">
            <div className="sticky top-0 z-20 -mx-1 bg-zinc-50/95 px-1 pt-0.5 pb-2 backdrop-blur">{languageTabs}</div>

            <a
              href={previewUrl(market, mode)}
              target="_blank"
              rel="noopener"
              className={buttonClass('outline', 'sm', 'w-full lg:hidden')}
            >
              <Eye className="size-4" />
              {t('معاينة الصفحة')}
            </a>

            <ul>
              <Row
                id={ANNOUNCEMENT}
                icon={Megaphone}
                name={t('الشريط العلوي')}
                info={announcementInfo}
                warn={false}
                off={!announcement.enabled}
                open={open === ANNOUNCEMENT}
                onToggle={() => toggle(ANNOUNCEMENT)}
                actions={
                  <button
                    type="button"
                    className={ICON_BUTTON}
                    aria-label={announcement.enabled ? t('إخفاء الشريط العلوي') : t('إظهار الشريط العلوي')}
                    title={announcement.enabled ? t('إخفاء') : t('إظهار')}
                    onClick={() => change((prev) => ({ ...prev, announcement: { ...prev.announcement, enabled: !prev.announcement.enabled } }))}
                  >
                    {announcement.enabled ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                  </button>
                }
              >
                <AnnouncementForm
                  announcement={announcement}
                  onChange={(update) => change((prev) => ({ ...prev, announcement: update(prev.announcement) }))}
                  ready={ready}
                />
              </Row>
            </ul>

            <div className="pt-2">
              <p className="font-medium text-zinc-900">{t('أقسام الصفحة')}</p>
              <p className="text-xs text-zinc-500">{t('اسحب ⠿ لتغيير الترتيب، واضغط على قسم لتعديله. يمكنك أيضاً الضغط على أي قسم في المعاينة.')}</p>
            </div>

            {sections.length === 0 ? (
              <p className="rounded-xl border border-dashed border-zinc-300 px-4 py-6 text-center text-sm text-zinc-500">{t('الصفحة فارغة: أضف قسماً.')}</p>
            ) : null}
            <ol ref={list} className={cn('space-y-2', dragging && 'select-none')}>
              {sections.map((section, i) => {
                const label = { name: t(SECTION_LABELS[section.type].name), about: t(SECTION_LABELS[section.type].about) };
                const info = describe(t, section, ready, now);
                const isOpen = open === section.id;
                return (
                  <Row
                    key={section.id}
                    id={section.id}
                    icon={ICONS[section.type]}
                    name={label.name}
                    info={section.hidden ? t('مخفي عن الزبائن') : info.problem ? t('لا يظهر للزبائن: {problem}', { problem: info.problem }) : info.text || label.about}
                    warn={!section.hidden && !!info.problem}
                    off={section.hidden}
                    open={isOpen}
                    dragging={dragging === section.id}
                    onToggle={() => toggle(section.id)}
                    onDrag={startDragging(section.id)}
                    actions={
                      <button
                        type="button"
                        className={ICON_BUTTON}
                        aria-label={section.hidden ? t('إظهار {name}', { name: label.name }) : t('إخفاء {name}', { name: label.name })}
                        title={section.hidden ? t('إظهار') : t('إخفاء')}
                        onClick={() => changeSection(section.id)((s) => ({ ...s, hidden: !s.hidden }))}
                      >
                        {section.hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    }
                  >
                    {section.hidden ? (
                      <p className="rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-600">{t('هذا القسم مخفي عن الزبائن. أظهره بزر العين.')}</p>
                    ) : null}
                    <SectionForm section={section} onChange={changeSection(section.id)} products={products} ready={ready} />
                    <div className="flex flex-wrap items-center gap-1 border-t border-zinc-100 pt-3">
                      <button
                        type="button"
                        className={ICON_BUTTON}
                        aria-label={t('نقل القسم إلى الأعلى')}
                        title={t('إلى الأعلى')}
                        disabled={i === 0}
                        onClick={() => change((prev) => ({ ...prev, sections: moveItem(prev.sections, i, i - 1) }))}
                      >
                        <ArrowUp className="size-4" />
                      </button>
                      <button
                        type="button"
                        className={ICON_BUTTON}
                        aria-label={t('نقل القسم إلى الأسفل')}
                        title={t('إلى الأسفل')}
                        disabled={i === sections.length - 1}
                        onClick={() => change((prev) => ({ ...prev, sections: moveItem(prev.sections, i, i + 1) }))}
                      >
                        <ArrowDown className="size-4" />
                      </button>
                      <Button variant="ghost" size="sm" disabled={sections.length >= HOME_LIMITS.sections} onClick={() => duplicate(section.id)}>
                        <Copy className="size-4" />
                        {t('نسخ القسم')}
                      </Button>
                      <Button variant="ghost" size="sm" className="ms-auto text-rose-600 hover:bg-rose-50" onClick={() => remove(section.id)}>
                        <Trash className="size-4" />
                        {t('حذف القسم')}
                      </Button>
                    </div>
                  </Row>
                );
              })}
            </ol>

            {sections.length < HOME_LIMITS.sections ? (
              <Button variant="outline" className="w-full border-dashed" onClick={() => dialog.current?.showModal()}>
                <Plus className="size-4" />
                {t('إضافة قسم')}
              </Button>
            ) : (
              <p className="text-center text-sm text-zinc-500">{t('وصلت إلى {sections} قسماً، وهو الحد الأقصى.', { sections: HOME_LIMITS.sections })}</p>
            )}
            <p className="text-xs leading-relaxed text-zinc-500">
              {t('رأس الصفحة (الشعار والقائمة) وأسفلها ثابتان في كل الصفحات. النص الفارغ في لغة يعرض النص الجاهز المترجم، أو لا يظهر.')}
            </p>
          </div>
        </TextLanguage.Provider>

        {/* Preview */}
        <div className="hidden min-w-0 flex-1 flex-col gap-2 lg:flex">
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label={t('حجم المعاينة')} className="flex gap-1 rounded-xl bg-zinc-200/60 p-1">
              {(
                [
                  ['desktop', Monitor, t('كمبيوتر')],
                  ['phone', Smartphone, t('هاتف')],
                ] as const
              ).map(([value, Icon, name]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={device === value}
                  title={name}
                  aria-label={name}
                  onClick={() => setDevice(value)}
                  className={cn('grid h-7 w-9 place-items-center rounded-lg transition', device === value ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800')}
                >
                  <Icon className="size-4" />
                </button>
              ))}
            </div>
            {markets.length > 1 ? (
              <select
                aria-label={t('الدولة في المعاينة')}
                value={market?.country ?? ''}
                onChange={(e) => {
                  const next = markets.find((m) => m.country === e.target.value);
                  if (!next) return;
                  setMarket(next);
                  reload({ market: next });
                }}
                className="h-9 max-w-60 rounded-xl border border-zinc-300 bg-white px-2 text-sm text-zinc-700 focus:border-brand-600 focus:outline-none"
              >
                {markets.map((m) => (
                  <option key={m.country} value={m.country}>
                    {m.label}
                  </option>
                ))}
              </select>
            ) : null}
            <span className="ms-auto flex items-center gap-1.5 text-xs text-zinc-500">
              {draftError ? (
                <span className="text-rose-600">{t('المعاينة لم تتحدث: {draftError}', { draftError })}</span>
              ) : saving || waiting ? (
                <>
                  <Spinner className="size-3.5" />
                  {t('تحديث المعاينة…')}
                </>
              ) : mode === 'draft' && dirty ? (
                t('معاينة تغييراتك (لم تُنشر بعد)')
              ) : (
                t('الصفحة كما يراها الزبائن')
              )}
            </span>
            <button type="button" className={ICON_BUTTON} aria-label={t('إعادة تحميل المعاينة')} title={t('إعادة تحميل')} onClick={() => reload()}>
              <RotateCw className="size-4" />
            </button>
            <a href={previewUrl(market, mode)} target="_blank" rel="noopener" className={ICON_BUTTON} aria-label={t('فتح المعاينة في نافذة جديدة')} title={t('نافذة جديدة')}>
              <ExternalLink className="size-4" />
            </a>
          </div>
          <div ref={box} className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100">
            {size.width > 0
              ? frames.src.map((src, i) =>
                  src ? (
                    <iframe
                      key={i}
                      ref={frameRefs[i]}
                      src={src}
                      title={i === frames.shown ? t('معاينة الصفحة الرئيسية') : t('المعاينة التالية')}
                      aria-hidden={i !== frames.shown}
                      tabIndex={i === frames.shown ? undefined : -1}
                      onLoad={() => onFrameLoad(i)}
                      style={frameStyle}
                      className={cn(
                        'absolute origin-top-left border-0 bg-white',
                        !desktop && 'rounded-[1.75rem] shadow-xl ring-1 ring-zinc-300',
                        i === frames.shown ? 'z-10' : 'pointer-events-none opacity-0',
                      )}
                    />
                  ) : null,
                )
              : null}
          </div>
        </div>
      </div>

      <datalist id={LINK_LIST_ID}>
        <option value="#products">{t('المنتجات في الصفحة الرئيسية')}</option>
        {sections.map((section) => (
          <option key={section.id} value={`#${sectionAnchor(section.id)}`}>{t('قسم: {name}', { name: t(SECTION_LABELS[section.type].name) })}</option>
        ))}
        {products
          .filter((product) => product.active)
          .map((product) => (
            <option key={product.id} value={`/p/${product.slug}`}>
              {product.name}
            </option>
          ))}
        <option value="/policies/shipping">{t('سياسة الشحن والتوصيل')}</option>
        <option value="/policies/returns">{t('سياسة الاستبدال والإرجاع')}</option>
        <option value="/policies/privacy">{t('سياسة الخصوصية')}</option>
        {whatsapp ? <option value={`https://wa.me/${whatsapp.replace(/\D/g, '')}`}>{t('واتساب')}</option> : null}
      </datalist>

      <dialog
        ref={dialog}
        aria-labelledby="add-section-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-auto max-h-[85dvh] w-[min(46rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-zinc-950/40"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-100 bg-white px-5 py-3.5">
          <h2 id="add-section-title" className="font-semibold text-zinc-900">
            {t('إضافة قسم')}
          </h2>
          <button type="button" className={ICON_BUTTON} aria-label={t('إغلاق')} onClick={() => dialog.current?.close()}>
            <X className="size-4" />
          </button>
        </div>
        <div className="grid gap-2 p-4 sm:grid-cols-2">
          {SECTION_TYPES.map((type) => {
            const Icon = ICONS[type];
            return (
              <button
                key={type}
                type="button"
                onClick={() => addSection(type)}
                className="flex items-start gap-3 rounded-xl border border-zinc-200 p-3 text-start transition hover:border-brand-400 hover:bg-brand-50/60"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
                  <Icon className="size-5" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-zinc-900">{t(SECTION_LABELS[type].name)}</span>
                  <span className="block text-xs leading-relaxed text-zinc-500">{t(SECTION_LABELS[type].about)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </dialog>
    </div>
  );
}
