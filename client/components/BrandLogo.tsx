/** The le3eb brand mark and wordmark shown at the start edge of the Home top bar. */
export function BrandLogo() {
  return (
    <div dir="ltr" className="flex shrink-0 items-center gap-[7px] text-[29px] font-black leading-none tracking-[-1.65px] text-white">
      <svg aria-hidden="true" width="36" height="33" viewBox="0 0 40 34">
        <path d="M4 15Q8 3 18 4Q36 1 38 16L39 25Q36 35 26 27L22 23H14L9 28Q-1 34 1 22Z" fill="#bba6ff" />
        <path d="M14 12l-2 6m13-6-2 6" stroke="#171426" strokeWidth="4" strokeLinecap="round" />
      </svg>
      <span className="inline-block -skew-x-[10deg]">le3eb</span>
    </div>
  );
}
