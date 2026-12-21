/**
 * Mounts the 3D desk once its stage is on screen. All 3D code sits behind the
 * dynamic import below, in a chunk of its own, so a page that never shows the
 * stage never downloads it.
 */
export type DeskState = 'poster' | 'loading' | 'ready' | 'failed';

function setState(stage: HTMLElement, state: DeskState): void {
  stage.dataset['deskState'] = state;
}

export function startDesk(stage: HTMLElement): void {
  const canvas = stage.querySelector('canvas');
  if (!canvas) return;
  // If the GPU drops the canvas, the poster comes back.
  canvas.addEventListener('webglcontextlost', () => setState(stage, 'failed'));
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    setState(stage, 'loading');
    import('../components/desk/scene/mount')
      .then(({ mountDesk }) => mountDesk(stage, canvas))
      .then(() => {
        // A context lost while the scene loaded has already failed the stage.
        if (stage.dataset['deskState'] === 'loading') setState(stage, 'ready');
      })
      .catch((error: unknown) => {
        // The poster and the Quick view content stay; the console keeps the cause.
        setState(stage, 'failed');
        reportError(error);
      });
  });
  observer.observe(stage);
}
