// The small preview of an experiment in the sidebar. It is drawn again only when its own experiment changes (or the
// significance symbols or colour palettes, which all graphs share), not with every change to another one.
import { memo } from 'react';
import GraphSVG from '../graph/GraphSVG';
import { getStarScale } from '../model/starScale';
import { allPalettes } from '../palettes';
import type { Sheet } from '../types';

const Preview = memo(function Preview({ sheet }: { sheet: Sheet; /** changes when something shared by all graphs does */ shared: string }) {
  return <div className="exp-thumb"><GraphSVG sheet={sheet} forExport /></div>;
});
/** Read once for the whole list. */
export const sharedLook = () => JSON.stringify([getStarScale(), allPalettes()]);
export default Preview;
