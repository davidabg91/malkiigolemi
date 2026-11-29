/**
 * The fir garland on a panel's top edge (see christmas.css, "The fir garland"): swags hanging between
 * hooks, a bunch on every hook, and at each corner an end with the garland's tail hanging down.
 * Three swags are always here; the stylesheet shows one, two or all three, as the panel's width asks.
 * Decoration only: hidden from screen readers, and not there at all unless it is switched on.
 */
export function FirGarland() {
  return (
    <span className="xmas-fir" aria-hidden>
      <span className="rail">
        <i className="swag swag-1" />
        <i className="swag swag-2" />
        <i className="swag swag-3" />
        <i className="knot knot-1" />
        <i className="knot knot-2" />
        <i className="end" />
        <i className="end end-right" />
      </span>
    </span>
  );
}
