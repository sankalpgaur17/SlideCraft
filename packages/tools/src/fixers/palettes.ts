/** A theme palette for the Colours tool's palette swap: six accent colours (`RRGGBB`). */
export interface ColourPalette {
  id: string;
  name: string;
  accents: readonly [string, string, string, string, string, string];
}

/** The preset palettes offered by the Colours tool (accent1 … accent6). */
export const COLOUR_PALETTES: readonly ColourPalette[] = Object.freeze([
  {
    id: 'classic',
    name: 'Classic blue',
    accents: ['1F4E79', '2E75B6', 'ED7D31', 'A5A5A5', 'FFC000', '70AD47'],
  },
  {
    id: 'ocean',
    name: 'Ocean',
    accents: ['005F73', '0A9396', '94D2BD', 'E9D8A6', 'EE9B00', 'CA6702'],
  },
  {
    id: 'forest',
    name: 'Forest',
    accents: ['2D6A4F', '40916C', '74C69D', 'B7E4C7', 'D4A373', '6C584C'],
  },
  {
    id: 'sunset',
    name: 'Sunset',
    accents: ['9D0208', 'D00000', 'E85D04', 'F48C06', 'FAA307', '6A040F'],
  },
  {
    id: 'slate',
    name: 'Slate',
    accents: ['334155', '475569', '0EA5E9', '64748B', 'F59E0B', '10B981'],
  },
  {
    id: 'berry',
    name: 'Berry',
    accents: ['5A189A', '7B2CBF', '9D4EDD', 'C77DFF', 'E0AAFF', 'FF6D00'],
  },
  {
    id: 'saffron',
    name: 'Saffron',
    accents: ['E76F00', 'FF9933', '138808', '000080', 'B5651D', '5F6B6D'],
  },
  {
    id: 'mono',
    name: 'Monochrome',
    accents: ['262626', '404040', '595959', '7F7F7F', 'A6A6A6', 'C00000'],
  },
] as ColourPalette[]);
