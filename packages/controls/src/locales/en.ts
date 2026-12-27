export const en = {
  noDescription: "No description.",
  length: "Length",
  distance: (value: number, units: string) =>
    `${value.toLocaleString("en", value > 0 && value < 0.01 ? { maximumSignificantDigits: 2 } : { maximumFractionDigits: 2 })} ${units}`,
  centerOnMap: "Center on map",
  centerEntity: "Center this entity on the map",
  mapNavigation: "Map navigation",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  fitMap: "Fit map",
  contentTypes: { url: "Open link", document: "Open document", media: "Open media" } as Record<
    string,
    string
  >,
  openContent: "Open content",
};
