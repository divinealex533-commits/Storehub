export default function ProofLink({ kind, id }: { kind: 'subscription' | 'checkout' | 'deposit' | 'commission'; id: string }) {
  return (
    <a href={`/api/proof/${kind}/${id}`} target="_blank" rel="noopener noreferrer" className="block w-20">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/proof/${kind}/${id}`} alt="Payment receipt" className="h-16 w-20 rounded-lg border border-line object-cover" />
      <span className="mt-1 block text-xs font-medium text-accent-text">Open receipt</span>
    </a>
  );
}
