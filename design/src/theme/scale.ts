// Radius, elevation and motion tokens. Plain module without imports.
export const RADIUS = { none: 0, sm: 4, md: 6, lg: 8 } as const;

// All shadows are built on the `widget.shadow` token.
export const SHADOWS = {
  menu: '0 4px 16px',
  float: '0 8px 24px',
  dialog: '0 12px 40px',
  popout: '0 16px 48px',
  palette: '0 16px 56px',
} as const;

export const MOTION = { fast: 100, normal: 160 } as const;
export const EASING = 'cubic-bezier(0.2, 0, 0, 1)';
