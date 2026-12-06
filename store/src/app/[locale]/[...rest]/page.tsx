import { notFound } from 'next/navigation';

/** Unknown storefront URLs render the translated 404 page inside the store layout. */
export default function CatchAll() {
  notFound();
}
