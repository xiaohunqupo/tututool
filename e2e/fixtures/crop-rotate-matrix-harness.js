
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const TOL = 1.5;
  const failures = [];
  const passes = [];
  const log = [];

  function clickText(t) {
    const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === t);
    if (!b) return false;
    b.click();
    return true;
  }

  function clickRail(t) {
    const b = [...document.querySelectorAll('nav.rail button')].find(
      (x) => x.innerText.trim() === t || x.getAttribute('title') === t,
    );
    if (!b) return false;
    b.click();
    return true;
  }

  function setNativeValue(el, value) {
    const desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
    desc.set.call(el, String(value));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function findAngleInput() {
    return (
      [...document.querySelectorAll('.panel .t-input__inner')].find((i) => {
        const n = Number(i.value);
        return Number.isFinite(n) && Math.abs(n) <= 180;
      }) || null
    );
  }

  function setRotateMode(mode) {
    // Prefer the rotate-group radios: match/free/internal appear once; size appears twice.
    const radios = [...document.querySelectorAll('input.t-radio-button__former[value="' + mode + '"]')];
    const target = mode === 'size' ? radios[radios.length - 1] : radios[0];
    target?.closest('label')?.click();
  }

  function pickSizeTab() {
    [...document.querySelectorAll('label.t-radio-button')]
      .find((l) => l.innerText.trim() === '尺寸' && l.querySelector('input[value=size]'))
      ?.click();
  }

  function pickRatioTab() {
    [...document.querySelectorAll('label.t-radio-button')]
      .find((l) => l.innerText.trim() === '比例')
      ?.click();
  }

  function pickListItem(pred) {
    const item = [...document.querySelectorAll('li')].find((li) => pred(li.innerText.replace(/\s+/g, ' ')));
    item?.click();
    return !!item;
  }

  function readSnapEdges() {
    const hole = document.querySelector('.crop-hole');
    if (!hole) return { l: false, r: false, t: false, b: false, count: 0 };
    const l = hole.classList.contains('snap-l');
    const r = hole.classList.contains('snap-r');
    const t = hole.classList.contains('snap-t');
    const b = hole.classList.contains('snap-b');
    return { l, r, t, b, count: [l, r, t, b].filter(Boolean).length };
  }

  /** Doc-px crop frame from hole CSS (must stay integer for CSS scale lock). */
  function readHoleFrame() {
    const hole = document.querySelector('.crop-hole');
    if (!hole) return null;
    const m = /left:\s*([\d.]+)px;\s*top:\s*([\d.]+)px;\s*width:\s*([\d.]+)px;\s*height:\s*([\d.]+)/.exec(
      hole.getAttribute('style') || '',
    );
    if (!m) return null;
    return { left: +m[1], top: +m[2], width: +m[3], height: +m[4] };
  }

  function isIntegerFrame(frame) {
    if (!frame) return false;
    return [frame.left, frame.top, frame.width, frame.height].every(
      (n) => Number.isFinite(n) && Math.abs(n - Math.round(n)) < 1e-9,
    );
  }

  function holeWithinViewport(tol = 4) {
    const hole = document.querySelector('.crop-hole');
    const vp = document.querySelector('.viewport');
    if (!hole || !vp) return { ok: false, reason: 'missing-dom' };
    const h = hole.getBoundingClientRect();
    const v = vp.getBoundingClientRect();
    return {
      ok:
        h.left >= v.left - tol &&
        h.right <= v.right + tol &&
        h.top >= v.top - tol &&
        h.bottom <= v.bottom + tol,
      spill: {
        left: +(v.left - h.left).toFixed(2),
        right: +(h.right - v.right).toFixed(2),
        top: +(v.top - h.top).toFixed(2),
        bottom: +(h.bottom - v.bottom).toFixed(2),
      },
      hole: { w: +h.width.toFixed(1), h: +h.height.toFixed(1) },
    };
  }

  async function pointerOnHole(moves) {
    const hole = document.querySelector('.crop-hole');
    if (!hole) return null;
    const hr = hole.getBoundingClientRect();
    const x0 = hr.left + hr.width / 2;
    const y0 = hr.top + hr.height / 2;
    const id = 21;
    hole.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: x0,
        clientY: y0,
        pointerId: id,
        pointerType: 'mouse',
        buttons: 1,
      }),
    );
    for (const [dx, dy] of moves) {
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: x0 + dx,
          clientY: y0 + dy,
          pointerId: id,
          pointerType: 'mouse',
          buttons: 1,
        }),
      );
      await sleep(16);
    }
    const last = moves[moves.length - 1] || [0, 0];
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        clientX: x0 + last[0],
        clientY: y0 + last[1],
        pointerId: id,
        pointerType: 'mouse',
        buttons: 0,
      }),
    );
    await sleep(120);
    return { x0, y0, before: hr };
  }

  function measureLayout() {
    const scaler = document.querySelector('.canvas-scaler');
    const hole = document.querySelector('.crop-hole');
    const vp = document.querySelector('.viewport');
    const canvas = document.querySelector('canvas.lower-canvas');
    if (!scaler || !hole || !vp || !canvas) {
      return { ok: false, reason: 'missing-dom' };
    }
    const s = scaler.getBoundingClientRect();
    const h = hole.getBoundingClientRect();
    const v = vp.getBoundingClientRect();
    const boardOx = h.left + h.width / 2 - (s.left + s.width / 2);
    const boardOy = h.top + h.height / 2 - (s.top + s.height / 2);
    const vpDx = h.left + h.width / 2 - (v.left + v.width / 2);
    const vpDy = h.top + h.height / 2 - (v.top + v.height / 2);
    const covers =
      s.left <= v.left + 2 &&
      s.right >= v.right - 2 &&
      s.top <= v.top + 2 &&
      s.bottom >= v.bottom - 2;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const scaleX = canvas.width / Math.max(1, s.width);
    const scaleY = canvas.height / Math.max(1, s.height);
    const fx = (h.left - s.left) * scaleX;
    const fy = (h.top - s.top) * scaleY;
    const fw = h.width * scaleX;
    const fh = h.height * scaleY;
    let opaque = 0;
    for (let u = 0.35; u <= 0.65; u += 0.05) {
      for (let vv = 0.35; vv <= 0.65; vv += 0.05) {
        const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(fx + fw * u)));
        const y = Math.min(canvas.height - 1, Math.max(0, Math.floor(fy + fh * vv)));
        if (ctx.getImageData(x, y, 1, 1).data[3] > 8) opaque++;
      }
    }
    const centered =
      Math.abs(vpDx) < TOL && Math.abs(vpDy) < TOL && Math.abs(boardOx) < TOL && Math.abs(boardOy) < TOL;
    return {
      ok: centered && opaque > 0,
      centered,
      covers,
      opaque,
      vpDx: +vpDx.toFixed(2),
      vpDy: +vpDy.toFixed(2),
      boardOx: +boardOx.toFixed(2),
      boardOy: +boardOy.toFixed(2),
      dim: document.querySelector('.crop-label')?.textContent || null,
    };
  }

  function record(result) {
    if (!result.ok) failures.push(result);
    else passes.push(result.tag);
    log.push(result);
    return result;
  }

  function probe(tag) {
    return record({ tag, ...measureLayout() });
  }

  function probeSnap(tag, pred) {
    const snap = readSnapEdges();
    const layout = measureLayout();
    return record({
      tag,
      ok: Boolean(layout.ok) && Boolean(pred(snap)),
      snap,
      ...layout,
    });
  }

  async function loadAndEnter() {
    const res = await fetch('/crop-test.png');
    const blob = await res.blob();
    const file = new File([blob], 'crop-test.png', { type: 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(file);
    const drop = new DragEvent('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: dt });
    document.querySelector('.tt-page')?.dispatchEvent(drop);
    await sleep(500);
    if ([...document.querySelectorAll('button')].some((b) => b.innerText.trim() === '编辑')) {
      clickText('编辑');
      await sleep(300);
    }
    clickText('调整');
    await sleep(500);
    if (!document.querySelector('.crop-hole')) throw new Error('failed to enter crop');
  }

  async function setAngle(deg, { liveSteps = 0 } = {}) {
    const ang = findAngleInput();
    if (!ang) throw new Error('no angle input');
    if (liveSteps > 0) {
      const cur = Number(ang.value) || 0;
      const step = (deg - cur) / liveSteps;
      for (let i = 1; i <= liveSteps; i++) {
        setNativeValue(ang, Math.round(cur + step * i));
        await sleep(18);
      }
    } else {
      setNativeValue(ang, deg);
    }
    ang.dispatchEvent(new Event('change', { bubbles: true }));
    ang.blur();
    await sleep(180);
  }

  async function panHole(dxPx, dyPx) {
    const hole = document.querySelector('.crop-hole');
    if (!hole) return;
    const hr = hole.getBoundingClientRect();
    const x0 = hr.left + hr.width / 2;
    const y0 = hr.top + hr.height / 2;
    hole.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: x0,
        clientY: y0,
        pointerId: 11,
        pointerType: 'mouse',
        buttons: 1,
      }),
    );
    const steps = 8;
    for (let i = 1; i <= steps; i++) {
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: x0 + (dxPx * i) / steps,
          clientY: y0 + (dyPx * i) / steps,
          pointerId: 11,
          pointerType: 'mouse',
          buttons: 1,
        }),
      );
      await sleep(14);
    }
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        clientX: x0 + dxPx,
        clientY: y0 + dyPx,
        pointerId: 11,
        pointerType: 'mouse',
        buttons: 0,
      }),
    );
    await sleep(220);
  }

  async function dragHandle(dir, dxPx, dyPx) {
    const handle = document.querySelector('.crop-handle.is-' + dir);
    if (!handle) return;
    const r = handle.getBoundingClientRect();
    const x0 = r.left + r.width / 2;
    const y0 = r.top + r.height / 2;
    handle.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: x0,
        clientY: y0,
        pointerId: 12,
        pointerType: 'mouse',
        buttons: 1,
      }),
    );
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: x0 + (dxPx * i) / steps,
          clientY: y0 + (dyPx * i) / steps,
          pointerId: 12,
          pointerType: 'mouse',
          buttons: 1,
        }),
      );
      await sleep(14);
    }
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        clientX: x0 + dxPx,
        clientY: y0 + dyPx,
        pointerId: 12,
        pointerType: 'mouse',
        buttons: 0,
      }),
    );
    await sleep(220);
  }

  async function wheelZoom(outTicks, inTicks) {
    const hole = document.querySelector('.crop-hole');
    if (!hole) return;
    const hr = hole.getBoundingClientRect();
    const hx = hr.left + hr.width / 2;
    const hy = hr.top + hr.height / 2;
    for (let i = 0; i < outTicks; i++) {
      hole.dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          clientX: hx,
          clientY: hy,
          deltaY: 100,
        }),
      );
      await sleep(16);
    }
    for (let i = 0; i < inTicks; i++) {
      hole.dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          clientX: hx,
          clientY: hy,
          deltaY: -100,
        }),
      );
      await sleep(16);
    }
    await sleep(80);
  }

  async function waitFor(pred, ms = 4000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (pred()) return true;
      await sleep(40);
    }
    return pred();
  }

  async function resetSession() {
    // No panel reset button (§0). Soft-reset for the matrix: reload fixture (clears
    // crop without baking a half-finished board), remount Adjust to startCrop.
    const res = await fetch('/crop-test.png');
    const blob = await res.blob();
    const file = new File([blob], 'crop-test.png', { type: 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(file);
    const drop = new DragEvent('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: dt });
    document.querySelector('.tt-page')?.dispatchEvent(drop);
    await sleep(450);

    if (document.querySelector('.tt-submenu.adjust') || document.querySelector('.crop-hole')) {
      // tool.annotate was renamed 文字 → 添加; leave adjust via §0 tool switch.
      if (!clickRail('添加')) throw new Error('rail: 添加 not found');
      if (
        !(await waitFor(
          () =>
            !!document.querySelector('.tt-submenu.annotate') &&
            !document.querySelector('.crop-hole'),
        ))
      ) {
        throw new Error('did not leave adjust');
      }
      await sleep(80);
    }

    if (!clickRail('调整')) throw new Error('rail: 调整 not found');
    if (!(await waitFor(() => !!document.querySelector('.crop-hole')))) {
      throw new Error('failed to re-enter crop');
    }
    setRotateMode('match');
    await sleep(40);
    await setAngle(0);
  }

  // ——— setup ———
  await loadAndEnter();
  probe('enter');
  {
    const frame = readHoleFrame();
    record({
      tag: 'enter/integer-frame',
      ok: isIntegerFrame(frame),
      frame,
      reason: isIntegerFrame(frame) ? undefined : 'frame-not-integer',
    });
  }

  const modes = ['match', 'free', 'internal', 'size'];
  const sizeCases = [
    { id: 'free', run: async () => pickListItem((t) => t.includes('自由裁剪')) },
    {
      id: 'preset1080',
      run: async () => {
        pickSizeTab();
        await sleep(40);
        pickListItem((t) => t.includes('朋友圈封面'));
      },
    },
    {
      id: 'ratio11',
      run: async () => {
        pickRatioTab();
        await sleep(40);
        pickListItem((t) => t.includes('1:1') && t.includes('正方形'));
      },
    },
    {
      id: 'preset900',
      run: async () => {
        pickSizeTab();
        await sleep(40);
        pickListItem((t) => t.includes('公众号首图'));
      },
    },
  ];

  // A. Per mode alone with continuous angle
  for (const mode of modes) {
    await resetSession();
    setRotateMode(mode);
    await sleep(40);
    await setAngle(mode === 'size' ? 35 : 40, { liveSteps: 8 });
    probe('solo/' + mode + '/angle');
    clickText('+30°');
    await sleep(200);
    probe('solo/' + mode + '/plus30');
    clickText('-90°');
    await sleep(200);
    probe('solo/' + mode + '/minus90');
  }

  // B. Size × mode matrix (compact angles)
  for (const size of sizeCases) {
    for (const mode of modes) {
      await resetSession();
      await size.run();
      await sleep(180);
      probe('size/' + size.id + '/' + mode + '/afterSize');
      setRotateMode(mode);
      await sleep(40);
      await setAngle(25, { liveSteps: 5 });
      probe('size/' + size.id + '/' + mode + '/rot25');
    }
  }

  // C. Drag × mode
  for (const mode of modes) {
    await resetSession();
    setRotateMode(mode);
    await sleep(40);
    await panHole(80, 50);
    probe('drag/' + mode + '/pan');
    await setAngle(30, { liveSteps: 4 });
    probe('drag/' + mode + '/panThenRot');
    await dragHandle('se', 40, 30);
    probe('drag/' + mode + '/handle');
    await wheelZoom(6, 0);
    probe('drag/' + mode + '/zoomOut');
    await setAngle(50, { liveSteps: 4 });
    probe('drag/' + mode + '/zoomThenRot');
  }

  // D. Continuous cross chain
  await resetSession();
  pickSizeTab();
  await sleep(40);
  pickListItem((t) => t.includes('方形主图'));
  await sleep(180);
  probe('chain/afterSquare');
  setRotateMode('free');
  await setAngle(20, { liveSteps: 6 });
  probe('chain/free20');
  await panHole(-60, 40);
  probe('chain/pan');
  await wheelZoom(5, 2);
  probe('chain/zoom');
  setRotateMode('match');
  await sleep(40);
  clickText('+30°');
  await sleep(200);
  probe('chain/match30');
  setRotateMode('internal');
  await sleep(40);
  await setAngle(55, { liveSteps: 5 });
  probe('chain/internal55');
  setRotateMode('size');
  await sleep(40);
  await setAngle(70, { liveSteps: 5 });
  probe('chain/size70');
  await dragHandle('e', 35, 0);
  probe('chain/handleE');
  setRotateMode('free');
  await sleep(40);
  clickText('-30°');
  await sleep(200);
  probe('chain/free-30');
  clickText('左右翻转');
  await sleep(180);
  probe('chain/flipH');
  pickRatioTab();
  await sleep(40);
  pickListItem((t) => t.includes('16:9'));
  await sleep(180);
  probe('chain/ratio169');
  setRotateMode('match');
  await sleep(40);
  clickText('+90°');
  await sleep(220);
  probe('chain/match90');

  // E. Shape × rotate
  await resetSession();
  document.querySelector('input[value=ellipse]')?.closest('label')?.click();
  await sleep(120);
  probe('shape/ellipse');
  setRotateMode('free');
  await setAngle(33, { liveSteps: 5 });
  probe('shape/ellipse/free33');
  setRotateMode('match');
  clickText('+30°');
  await sleep(200);
  probe('shape/ellipse/match30');
  document.querySelector('input[value=rect]')?.closest('label')?.click();
  await sleep(100);
  probe('shape/backRect');

  // F. Flip keeps flush edge-snap highlights (B.3)
  await resetSession();
  setRotateMode('match');
  await sleep(40);
  await setAngle(0);
  await sleep(180);
  probeSnap('flip/match/cover', (s) => s.count >= 2);
  clickText('左右翻转');
  await sleep(220);
  probeSnap('flip/match/flipH', (s) => s.count >= 2);
  clickText('上下翻转');
  await sleep(220);
  probeSnap('flip/match/flipV', (s) => s.count >= 2);

  await resetSession();
  setRotateMode('free');
  await sleep(40);
  await wheelZoom(0, 10);
  await panHole(160, 0);
  await sleep(120);
  {
    const before = readSnapEdges();
    if (before.count > 0) {
      probeSnap('flip/free/before', (s) => s.count > 0);
      clickText('左右翻转');
      await sleep(220);
      probeSnap('flip/free/flipH', (s) => s.count > 0);
    } else {
      // Pan missed the snap band — still exercise flip under free without blanking layout.
      clickText('左右翻转');
      await sleep(220);
      probe('flip/free/flipH-layout');
    }
  }

  // G. Regression: integer frame, click/micro-pan inert, size-mode stage clamp
  await resetSession();
  {
    const frame = readHoleFrame();
    record({
      tag: 'regress/integer-frame',
      ok: isIntegerFrame(frame),
      frame,
      reason: isIntegerFrame(frame) ? undefined : 'frame-not-integer',
    });
  }

  // Click + sub-threshold jitter must not nudge hole (A.6.3).
  {
    const hole = document.querySelector('.crop-hole');
    const before = hole.getBoundingClientRect();
    const frameBefore = readHoleFrame();
    await pointerOnHole([
      [2, 1],
      [4, 2],
    ]);
    const after = hole.getBoundingClientRect();
    const frameAfter = readHoleFrame();
    const dl = Math.abs(after.left - before.left);
    const dt = Math.abs(after.top - before.top);
    const frameSame =
      frameBefore &&
      frameAfter &&
      frameBefore.left === frameAfter.left &&
      frameBefore.top === frameAfter.top &&
      frameBefore.width === frameAfter.width &&
      frameBefore.height === frameAfter.height;
    record({
      tag: 'regress/click-no-nudge',
      ok: dl < 1 && dt < 1 && Boolean(frameSame),
      dl: +dl.toFixed(3),
      dt: +dt.toFixed(3),
      frameSame,
      reason: dl >= 1 || dt >= 1 ? 'hole-jumped' : frameSame ? undefined : 'frame-changed',
    });
  }

  // Cross threshold but almost no travel after rebase — still no stage rebuild nudge.
  {
    const hole = document.querySelector('.crop-hole');
    const before = hole.getBoundingClientRect();
    await pointerOnHole([[9, 0]]);
    const after = hole.getBoundingClientRect();
    const dl = Math.abs(after.left - before.left);
    const dt = Math.abs(after.top - before.top);
    record({
      tag: 'regress/thresh-only-no-nudge',
      ok: dl < 1.5 && dt < 1.5,
      dl: +dl.toFixed(3),
      dt: +dt.toFixed(3),
      reason: dl >= 1.5 || dt >= 1.5 ? 'hole-jumped' : undefined,
    });
  }

  // Size mode after heavy zoom-in: hole must stay on-stage while rotating (B.1 + A.1).
  await resetSession();
  setRotateMode('match');
  await sleep(40);
  await wheelZoom(0, 18);
  await sleep(80);
  setRotateMode('size');
  await sleep(60);
  {
    const atBegin = holeWithinViewport();
    record({
      tag: 'regress/size-clamp/after-zoom',
      ok: Boolean(atBegin.ok),
      ...atBegin,
      reason: atBegin.ok ? undefined : 'hole-offstage-after-zoom',
    });
  }
  await setAngle(45, { liveSteps: 6 });
  {
    const at45 = holeWithinViewport();
    const frame = readHoleFrame();
    record({
      tag: 'regress/size-clamp/rot45',
      ok: Boolean(at45.ok) && isIntegerFrame(frame),
      ...at45,
      frame,
      reason: !at45.ok
        ? 'hole-offstage-at-45'
        : isIntegerFrame(frame)
          ? undefined
          : 'frame-not-integer',
    });
  }
  await setAngle(0, { liveSteps: 4 });
  {
    const at0 = holeWithinViewport();
    probe('regress/size-clamp/back0');
    record({
      tag: 'regress/size-clamp/back0-onstage',
      ok: Boolean(at0.ok),
      ...at0,
      reason: at0.ok ? undefined : 'hole-offstage-back0',
    });
  }

  // Odd-height size preset must still land on integer frame top (no *.5).
  await resetSession();
  pickSizeTab();
  await sleep(40);
  pickListItem((t) => t.includes('公众号首图'));
  await sleep(200);
  {
    const frame = readHoleFrame();
    record({
      tag: 'regress/odd-height-integer',
      ok: isIntegerFrame(frame) && Boolean(frame && frame.height % 2 === 1),
      frame,
      reason: !frame
        ? 'no-frame'
        : !isIntegerFrame(frame)
          ? 'frame-not-integer'
          : frame.height % 2 !== 1
            ? 'expected-odd-height-preset'
            : undefined,
    });
  }
  setRotateMode('size');
  await sleep(40);
  await setAngle(30, { liveSteps: 4 });
  {
    const frame = readHoleFrame();
    const onstage = holeWithinViewport();
    record({
      tag: 'regress/odd-height-size-rot',
      ok: isIntegerFrame(frame) && Boolean(onstage.ok),
      frame,
      ...onstage,
      reason: !isIntegerFrame(frame)
        ? 'frame-not-integer'
        : onstage.ok
          ? undefined
          : 'hole-offstage',
    });
  }

  return {
    total: log.length,
    passCount: passes.length,
    failCount: failures.length,
    failures,
    passes,
    // compact summary by prefix
    summary: log.reduce((acc, row) => {
      const prefix = row.tag.split('/').slice(0, 2).join('/');
      acc[prefix] = acc[prefix] || { ok: 0, fail: 0 };
      if (row.ok) acc[prefix].ok++;
      else acc[prefix].fail++;
      return acc;
    }, {}),
  };
})()
