export default function Logo({ name }: { name: string }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-[#22D3EE] font-display text-lg font-bold text-white">
        {name.slice(0, 1).toUpperCase()}
      </span>
      <span className="font-display text-lg font-bold text-white">{name}</span>
    </span>
  );
}
