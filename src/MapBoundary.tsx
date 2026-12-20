import { Component, type ReactNode } from 'react';

// A lazy Leaflet chunk can fail to load (offline first map open, or a
// stale tab after a deploy renamed the chunk). Without a boundary
// that rejection unmounts the whole app; with one, the list and
// controls stay usable. Shared by the full map (Downwind) and the
// expanded card's mini-map (RunCard).
export default class MapBoundary extends Component<
  { fallback: ReactNode; children: ReactNode }, { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
