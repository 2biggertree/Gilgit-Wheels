/** One ad on "My ads": photo and summary on top, buttons across the full width below. */
export function MyAdRow({
  thumb, title, price, status, tone, children,
}: {
  thumb?: string;
  title: string;
  price: string;
  status: string;
  tone: string;
  children: React.ReactNode;
}) {
  return (
    <li className="space-y-3 rounded-lg border border-stone-200 bg-white p-2">
      <div className="flex gap-3">
        <div className="aspect-[4/3] w-32 shrink-0 self-start overflow-hidden rounded-md bg-stone-100">
          {thumb && (
            // eslint-disable-next-line @next/next/no-img-element -- pre-sized thumbnail
            <img src={thumb} alt="" loading="lazy" className="h-full w-full object-cover" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="line-clamp-2 font-semibold" dir="auto">{title}</h2>
          <p className="font-bold text-brand-dark">{price}</p>
          <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{status}</span>
        </div>
      </div>
      {children}
    </li>
  );
}
