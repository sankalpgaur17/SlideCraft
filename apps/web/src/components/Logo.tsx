/** Brand logo; both variants are rendered and CSS shows the one for the current theme. */
export function Logo({ className = 'h-8 w-auto' }: { className?: string }) {
  return (
    <>
      <img
        src="/logo-light.svg"
        alt="SlideDeck"
        width={236}
        height={48}
        className={`logo-light ${className}`}
      />
      <img
        src="/logo-dark.svg"
        alt="SlideDeck"
        width={236}
        height={48}
        className={`logo-dark ${className}`}
      />
    </>
  );
}
