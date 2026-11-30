
function showView(viewName) {
  const targetView = document.querySelector(`[data-panel="${viewName}"]`);

  if (!targetView) {
    return;
  }

  views.forEach((view) => {
    view.hidden = view !== targetView;
  });

  navigationLinks.forEach((link) => {
    const isActive = viewName !== "overview" &&
      link.dataset.viewLink === viewName;

    link.classList.toggle("is-active", isActive);

    if (isActive) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });

  const heading = targetView.querySelector("h2");

  if (heading) {
    heading.focus();
  }
}