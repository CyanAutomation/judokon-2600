type ActionDockOptions = {
  actionsSelector: string;
  homeSelector: string;
  dockClass: string;
};

/** Place a shared action group in a viewport dock while preserving its desktop position and focus. */
function layoutActionDock(root: HTMLElement, options: ActionDockOptions): void {
  const actions = root.querySelector<HTMLElement>(options.actionsSelector);
  const home = root.querySelector<HTMLElement>(options.homeSelector);
  if (!actions || !home) return;
  const focused = actions.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
  let dock = root.querySelector<HTMLElement>(`.${options.dockClass}`);
  if (window.innerWidth <= 560) {
    if (!dock) {
      dock = document.createElement("div");
      dock.className = `action-dock ${options.dockClass}`;
      root.append(dock);
    }
    if (actions.parentElement !== dock) dock.append(actions);
  } else {
    if (home.nextElementSibling !== actions) home.after(actions);
    dock?.remove();
  }
  if (focused && document.activeElement !== focused) {
    focused.focus({ preventScroll: true });
    focused.scrollIntoView?.({ block: "nearest" });
  }
}

/** Reserve mobile setup actions outside the application's scroll region. */
export function layoutSetupActions(root: HTMLElement): void {
  layoutActionDock(root, {
    actionsSelector: ".setup-actions",
    homeSelector: ".setup-action-home",
    dockClass: "setup-action-dock"
  });
}

/** Reserve mobile match actions above notifications while leaving desktop actions in the match flow. */
export function layoutMatchActions(root: HTMLElement): void {
  layoutActionDock(root, {
    actionsSelector: ".game-actions",
    homeSelector: ".match-action-home",
    dockClass: "match-action-dock"
  });
}
