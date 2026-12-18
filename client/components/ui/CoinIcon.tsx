/**
 * The coin mark used everywhere an amount is in coins: the prototype's plain gold disc with a
 * darker inner ring and no letter. It sizes with the surrounding text unless a size is given,
 * and goes before the amount.
 */
export const CoinIcon = ({ className = 'size-[0.95em]' }: { className?: string }) => (
  <span aria-hidden="true" className={`${className} inline-block shrink-0 rounded-full bg-gold shadow-[inset_0_0_0_2px_rgba(0,0,0,0.14)]`} />
);
