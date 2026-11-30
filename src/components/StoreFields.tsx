/** Hidden fields every store form sends, so the server knows which store (and link prefix) it's for. */
export default function StoreFields({ storeId, base }: { storeId: string; base: string }) {
  return (
    <>
      <input type="hidden" name="storeId" value={storeId} />
      <input type="hidden" name="base" value={base} />
    </>
  );
}
