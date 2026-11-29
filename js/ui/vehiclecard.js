// Small card next to a vehicle clicked in the viewport: its live state (read-only; values are edited in
// Properties). It follows the vehicle, sits above it (below when there is no room) and hides when the
// vehicle is off screen. Content comes from vehicleFacts() in js/inspect.js.

const GAP = 10; // px between the vehicle and the card

export function createVehicleCard(parent, { onClose }) {
  const card = document.createElement('div');
  card.className = 'vcard';
  card.hidden = true;
  card.innerHTML = '<header><b class="vc-title"></b><span class="vc-state"></span><span class="spacer"></span>'
    + '<button class="icon-btn vc-close" title="Close (Esc)"><i data-lucide="x"></i></button></header><dl></dl>';
  parent.appendChild(card);
  lucide.createIcons();
  card.querySelector('.vc-close').onclick = onClose;
  card.addEventListener('pointerdown', (e) => e.stopPropagation()); // not a click on the road behind it

  // facts: from vehicleFacts(); rect: the vehicle on screen in parent pixels, or null when off screen
  function show(facts, rect) {
    if (!facts || !rect) { card.hidden = true; return; }
    card.hidden = false;
    card.querySelector('.vc-title').textContent = facts.title;
    const state = card.querySelector('.vc-state');
    state.textContent = facts.state;
    state.classList.toggle('danger', facts.tone === 'danger');
    const dl = card.querySelector('dl');
    if (dl.children.length !== facts.rows.length * 2) {
      dl.replaceChildren(...facts.rows.flatMap(() => [document.createElement('dt'), document.createElement('dd')]));
    }
    facts.rows.forEach(([label, value], i) => {
      if (dl.children[2 * i].textContent !== label) dl.children[2 * i].textContent = label;
      if (dl.children[2 * i + 1].textContent !== value) dl.children[2 * i + 1].textContent = value;
    });
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const left = Math.min(Math.max(4, (rect.x0 + rect.x1) / 2 - w / 2), parent.clientWidth - w - 4);
    const above = rect.y0 - GAP - h;
    card.style.left = `${left}px`;
    card.style.top = `${above >= 4 ? above : rect.y1 + GAP}px`;
  }

  return { show, hide: () => { card.hidden = true; } };
}
