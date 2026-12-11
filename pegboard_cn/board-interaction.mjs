import { minimumSpan, moveWidgets, planResize, side } from './layout.mjs';

export function place(element, { position, width, height }) {
  element.style.gridArea = `${Math.floor(position / side) + 1} / ${position % side + 1} / span ${height} / span ${width}`;
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function cellAt(board, event, bounded = false) {
  const { left, top, width, height } = board.getBoundingClientRect();
  if (!width || !height) return null;
  const x = Math.floor((event.clientX - left) * side / width);
  const y = Math.floor((event.clientY - top) * side / height);
  if (!bounded && (x < 0 || y < 0 || x >= side || y >= side)) return null;
  return { x: clamp(x, 0, side - 1), y: clamp(y, 0, side - 1) };
}

export function bindBoardInteraction(board, { getLayout, commit }) {
  let drag;
  let resize;
  const marker = document.createElement('div');
  marker.className = 'drop-marker';
  marker.setAttribute('aria-hidden', 'true');
  const mark = (geometry, valid, label = '') => {
    place(marker, geometry);
    marker.classList.toggle('blocked', !valid);
    marker.textContent = label;
    if (!marker.isConnected) board.append(marker);
  };
  const clearDrag = () => {
    if (!drag) return;
    drag = undefined;
    marker.remove();
  };
  const cancelResize = () => {
    if (!resize) return;
    const { handle, element, widget, pointerId } = resize;
    resize = undefined;
    if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    place(element, widget);
    marker.remove();
  };
  const widgetFor = handle => getLayout()?.widgets.find(item => item.id === handle.closest('.widget').dataset.id);
  const movePlan = (widget, position) => layout => moveWidgets(layout, widget.id, position);
  const resizePlan = (widget, width, height) => layout => planResize(layout, widget.id, width, height);
  const dragTarget = event => {
    const cell = cellAt(board, event);
    if (!cell) return null;
    const { widget, offsetX, offsetY } = drag;
    return clamp(cell.y - offsetY, 0, side - widget.height) * side + clamp(cell.x - offsetX, 0, side - widget.width);
  };
  const resizeTarget = event => {
    const cell = cellAt(board, event, true);
    if (!cell) return null;
    const { widget } = resize;
    return { ...widget, width: Math.max(minimumSpan(widget), cell.x - widget.position % side + 1),
      height: Math.max(minimumSpan(widget), cell.y - Math.floor(widget.position / side) + 1) };
  };

  board.addEventListener('dragstart', event => {
    const handle = event.target.closest('.move-handle');
    if (!handle || resize) return;
    const widget = widgetFor(handle);
    if (!widget) return;
    const cell = cellAt(board, event);
    const offsetX = (cell?.x ?? -1) - widget.position % side;
    const offsetY = (cell?.y ?? -1) - Math.floor(widget.position / side);
    drag = { widget, offsetX: offsetX >= 0 && offsetX < widget.width ? offsetX : 0,
      offsetY: offsetY >= 0 && offsetY < widget.height ? offsetY : 0 };
    event.dataTransfer.setData('text/plain', '');
    event.dataTransfer.effectAllowed = 'move';
  });
  board.addEventListener('dragover', event => {
    if (!drag) return;
    const position = dragTarget(event);
    if (position === null) return;
    event.preventDefault();
    const valid = movePlan(drag.widget, position)(getLayout()) !== null;
    event.dataTransfer.dropEffect = valid ? 'move' : 'none';
    mark({ ...drag.widget, position }, valid);
  });
  board.addEventListener('dragleave', event => {
    if (drag && !board.contains(event.relatedTarget)) marker.remove();
  });
  board.addEventListener('drop', event => {
    if (!drag) return;
    event.preventDefault();
    const position = dragTarget(event);
    const { widget } = drag;
    clearDrag();
    if (position !== null) commit(movePlan(widget, position));
  });
  document.addEventListener('dragend', clearDrag);

  board.addEventListener('pointerdown', event => {
    const handle = event.target.closest('.resize-handle');
    if (!handle || !event.isPrimary || event.button !== 0 || drag || resize) return;
    const widget = widgetFor(handle);
    if (!widget) return;
    handle.setPointerCapture(event.pointerId);
    handle.focus({ preventScroll: true });
    event.preventDefault();
    resize = { handle, element: handle.closest('.widget'), widget, pointerId: event.pointerId };
  });
  board.addEventListener('pointermove', event => {
    if (resize?.pointerId !== event.pointerId) return;
    const target = resizeTarget(event);
    if (!target) return;
    const { element, widget } = resize;
    const valid = resizePlan(widget, target.width, target.height)(getLayout()) !== null;
    place(element, valid ? target : widget);
    mark(target, valid, `${target.width} × ${target.height}`);
  });
  board.addEventListener('pointerup', event => {
    if (resize?.pointerId !== event.pointerId) return;
    const target = resizeTarget(event);
    const { widget } = resize;
    cancelResize();
    if (target) commit(resizePlan(widget, target.width, target.height));
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    board.addEventListener(type, event => { if (resize?.pointerId === event.pointerId) cancelResize(); });
  }

  const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  board.addEventListener('keydown', event => {
    if (event.key === 'Escape' && resize) {
      event.preventDefault();
      cancelResize();
      return;
    }
    const handle = event.target.closest('.move-handle, .resize-handle');
    if (!handle || drag || resize || !Object.hasOwn(directions, event.key)) return;
    const widget = widgetFor(handle);
    if (!widget) return;
    event.preventDefault();
    const [dx, dy] = directions[event.key];
    if (handle.classList.contains('resize-handle')) {
      commit(resizePlan(widget, widget.width + dx, widget.height + dy));
      return;
    }
    const x = widget.position % side + dx;
    const y = Math.floor(widget.position / side) + dy;
    if (x >= 0 && x < side && y >= 0 && y < side) commit(movePlan(widget, y * side + x));
  });
  return () => { clearDrag(); cancelResize(); };
}
