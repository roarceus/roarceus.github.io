interface Props {
  /** The lines to draw, in a 24 by 24 box. */
  d: string;
  className?: string;
}

/** A line icon on a plate's button (#359), in the button's color. The button says its name. */
export function Icon({ d, className = 'size-4.25' }: Props) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`${className} fill-none stroke-current stroke-2`}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}
