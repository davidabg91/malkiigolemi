/** Where the stars stand, in percent of the panel, with their size in pixels and which of three groups twinkles them. */
const STARS: [number, number, number, number][] = [
  [8, 14, 1.6, 0],
  [17, 34, 1.1, 1],
  [26, 9, 1.3, 2],
  [34, 24, 1.8, 0],
  [43, 12, 1.1, 1],
  [52, 30, 1.4, 2],
  [58, 7, 1.9, 1],
  [66, 21, 1.1, 0],
  [73, 38, 1.5, 2],
  [79, 11, 1.2, 0],
  [86, 28, 1.9, 1],
  [93, 16, 1.2, 2],
  [12, 52, 1.2, 2],
  [47, 46, 1.1, 0],
  [90, 50, 1.4, 1],
  [69, 55, 1.0, 2],
];

/**
 * The background of the home page's large panel at Christmas: a winter night sky. Northern lights drift
 * slowly behind the text, stars twinkle, and a large ice crystal turns in the corner. Everything is
 * decoration: hidden from screen readers and under the panel's content.
 */
export function WinterNight() {
  return (
    <div className="xmas-night" aria-hidden>
      <span className="aurora aurora-a" />
      <span className="aurora aurora-b" />
      <span className="aurora aurora-c" />
      {STARS.map(([x, y, size, group], i) => (
        <i key={i} className={`star star-${group}`} style={{ left: `${x}%`, top: `${y}%`, width: size * 2, height: size * 2 }} />
      ))}
      <span className="crystal" />
      <span className="crystal crystal-small" />
    </div>
  );
}
