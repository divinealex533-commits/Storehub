export default function Logo({ name }: { name: string }) {
  const words = name.split(' ');
  const first = words.length > 1 ? words.slice(0, Math.ceil(words.length / 2)).join(' ') : name;
  const rest = words.length > 1 ? words.slice(Math.ceil(words.length / 2)).join(' ') : '';
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-[#22D3EE] font-display text-lg font-bold text-white">
        {name.slice(0, 1).toUpperCase()}
      </span>
      {/* Long names stack onto two lines on phones */}
      <span className="font-display text-[15px] font-bold leading-[1.1] text-white sm:text-lg sm:leading-tight">
        {first}
        {rest && <><br className="sm:hidden" /><span className="hidden sm:inline"> </span>{rest}</>}
      </span>
    </span>
  );
}
