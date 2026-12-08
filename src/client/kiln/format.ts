export const tileLabel = (id: string) =>
  id === 'house' ? 'House seed' : `Tile #${id.slice(0, 5).toUpperCase()}`;
