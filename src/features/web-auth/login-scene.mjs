// Isometric scene adapted from docs/temp_new_require/login.html.
export function startLoginScene(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return () => {};

  const PALETTES = {
    light: {
      bg:          [243, 243, 245],
      top:         [236, 236, 240],
      left:        [217, 217, 223],
      right:       [198, 198, 206],
      rim:         [252, 252, 255],
      crest:       [242, 68, 68],
      crestAmt:    0.50,
      fogAmt:      0.42,
      // Bảng màu chữ 3D isometric & vật thể trôi nổi (Light Mode)
      textTop:     [255, 160, 160],
      textLeft:    [214, 90, 90],
      textRight:   [162, 56, 56],
      textRim:     [255, 238, 238],
      propTop:     [248, 248, 251],
      propLeft:    [226, 226, 232],
      propRight:   [205, 205, 214],
      propRim:     [255, 255, 255],
      bevelInset:  [234, 234, 240],
      bevelAccent: [235, 38, 38],
      qGlow:       'rgba(240, 24, 24, 0.92)',
      qCore:       '#ffffff',
      shadowFill:  'rgba(30, 20, 20, 0.13)'
    },
    dark: {
      bg:          [7, 7, 8],
      top:         [26, 26, 29],
      left:        [17, 17, 19],
      right:       [10, 10, 12],
      rim:         [44, 44, 49],
      crest:       [230, 22, 22],
      crestAmt:    0.64,
      fogAmt:      0.56,
      // Bảng màu chữ 3D isometric & vật thể trôi nổi (Dark Mode)
      textTop:     [246, 84, 84],
      textLeft:    [166, 26, 26],
      textRight:   [102, 12, 12],
      textRim:     [255, 188, 188],
      propTop:     [38, 38, 44],
      propLeft:    [25, 25, 30],
      propRight:   [15, 15, 19],
      propRim:     [78, 78, 88],
      bevelInset:  [18, 18, 22],
      bevelAccent: [245, 42, 42],
      qGlow:       'rgba(255, 42, 42, 0.98)',
      qCore:       '#ffecec',
      shadowFill:  'rgba(0, 0, 0, 0.58)'
    }
  };

  let W = 0, H = 0, DPR = 1;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  function mix(a, b, t) {
    return [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t
    ];
  }

  function rgb(c) {
    return 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
  }

  function rgba(c, a) {
    return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + a + ')';
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(W * DPR));
    canvas.height = Math.max(1, Math.round(H * DPR));
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function drawCube(cx, cy, tw, h, cTop, cLeft, cRight, cRim) {
    const hh = tw * 0.5;
    const ty = cy - h;

    // Mặt trên
    ctx.beginPath();
    ctx.moveTo(cx, ty - hh);
    ctx.lineTo(cx + tw, ty);
    ctx.lineTo(cx, ty + hh);
    ctx.lineTo(cx - tw, ty);
    ctx.closePath();
    ctx.fillStyle = cTop;
    ctx.fill();

    // Viền sáng mảnh ở 2 cạnh trên để tách khối sắc nét
    ctx.beginPath();
    ctx.moveTo(cx - tw, ty);
    ctx.lineTo(cx, ty - hh);
    ctx.lineTo(cx + tw, ty);
    ctx.strokeStyle = cRim;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Mặt bên trái
    ctx.beginPath();
    ctx.moveTo(cx - tw, ty);
    ctx.lineTo(cx, ty + hh);
    ctx.lineTo(cx, ty + hh + h);
    ctx.lineTo(cx - tw, ty + h);
    ctx.closePath();
    ctx.fillStyle = cLeft;
    ctx.fill();

    // Mặt bên phải
    ctx.beginPath();
    ctx.moveTo(cx + tw, ty);
    ctx.lineTo(cx, ty + hh);
    ctx.lineTo(cx, ty + hh + h);
    ctx.lineTo(cx + tw, ty + h);
    ctx.closePath();
    ctx.fillStyle = cRight;
    ctx.fill();
  }

  /* =========================================================================
     ISOMETRIC 3D CLAY TYPOGRAPHY ("AnsAsk Web") & SCATTERED PROPS
  ========================================================================= */
  const SPRITE_W = 1280;
  const SPRITE_H = 720;
  const CLAY_EXTRUDE = 16;

  let claySprite = null;
  let shadowSprite = null;
  let bakedPaletteRef = null;

  // Làm mịn kênh alpha nhẹ nhàng để giữ trọn độ sắc nét của lòng chữ bên trong
  function blurAlphaChannel(alphaSrc, w, h) {
    const tmp = new Float32Array(w * h);
    const dst = new Float32Array(w * h);
    const radius = 3;
    const inv = 1 / (radius * 2 + 1);

    for (let pass = 0; pass < 2; pass++) {
      const input = pass === 0 ? alphaSrc : dst;
      // Lọc ngang
      for (let y = 0; y < h; y++) {
        const rowOff = y * w;
        for (let x = 0; x < w; x++) {
          let sum = 0;
          for (let k = -radius; k <= radius; k++) {
            const sx = x + k < 0 ? 0 : (x + k >= w ? w - 1 : x + k);
            sum += input[rowOff + sx];
          }
          tmp[rowOff + x] = sum * inv;
        }
      }
      // Lọc dọc
      for (let x = 0; x < w; x++) {
        for (let y = 0; y < h; y++) {
          let sum = 0;
          for (let k = -radius; k <= radius; k++) {
            const sy = y + k < 0 ? 0 : (y + k >= h ? h - 1 : y + k);
            sum += tmp[sy * w + x];
          }
          dst[y * w + x] = sum * inv;
        }
      }
    }
    return dst;
  }

  // Vẽ chuỗi chữ với khoảng cách từng ký tự thoáng đãng để không dính khối khi chiếu 3D
  function drawTrackedText(fctx, text, centerX, centerY, tracking) {
    const chars = Array.from(text);
    const widths = chars.map(function (ch) {
      return fctx.measureText(ch).width;
    });
    const totalW = widths.reduce(function (acc, w) {
      return acc + w;
    }, 0) + tracking * Math.max(0, chars.length - 1);

    let cursorX = centerX - totalW * 0.5;
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const w = widths[i];
      fctx.strokeText(ch, cursorX + w * 0.5, centerY);
      fctx.fillText(ch, cursorX + w * 0.5, centerY);
      cursorX += w + tracking;
    }
  }

  // Dựng sẵn khối chữ 3D clay liền mạch (thoáng nét, bo cạnh tinh tế, tách khối rõ ràng)
  function bakeClayTextSprites(P) {
    // 1. Vẽ chữ 2D nét vừa phải, giãn chữ thoáng để giữ rõ các khoảng trống bên trong chữ
    const flatW = 1060;
    const flatH = 480;
    const flatCanvas = document.createElement('canvas');
    flatCanvas.width = flatW;
    flatCanvas.height = flatH;
    const fctx = flatCanvas.getContext('2d');

    fctx.clearRect(0, 0, flatW, flatH);
    fctx.font = "700 116px 'Quicksand', system-ui, -apple-system, sans-serif";
    fctx.textAlign = 'center';
    fctx.textBaseline = 'middle';
    fctx.lineJoin = 'round';
    fctx.lineCap = 'round';
    fctx.strokeStyle = '#ffffff';
    fctx.fillStyle = '#ffffff';
    fctx.lineWidth = 4;

    drawTrackedText(fctx, 'AnsAsk', flatW * 0.5, 134, 12);
    drawTrackedText(fctx, 'Web', flatW * 0.5, 326, 10);

    // 2. Chiếu mặt chữ lên mặt phẳng isometric 2:1
    const isoCanvas = document.createElement('canvas');
    isoCanvas.width = SPRITE_W;
    isoCanvas.height = SPRITE_H;
    const ictx = isoCanvas.getContext('2d');
    ictx.setTransform(1, 0.5, -1, 0.5, SPRITE_W * 0.5, SPRITE_H * 0.47);
    ictx.drawImage(flatCanvas, -flatW * 0.5, -flatH * 0.5);
    ictx.setTransform(1, 0, 0, 1, 0, 0);

    const flatImg = ictx.getImageData(0, 0, SPRITE_W, SPRITE_H).data;
    const rawAlpha = new Float32Array(SPRITE_W * SPRITE_H);
    for (let i = 0; i < rawAlpha.length; i++) {
      rawAlpha[i] = flatImg[i * 4 + 3];
    }

    // Trường độ cao bo tròn nhẹ giúp tạo khối nổi mềm mại mà không làm nhòe nét
    const smoothAlpha = blurAlphaChannel(rawAlpha, SPRITE_W, SPRITE_H);

    // 3. Kết xuất khối chữ 3D clay hoàn chỉnh
    const outCanvas = document.createElement('canvas');
    outCanvas.width = SPRITE_W;
    outCanvas.height = SPRITE_H;
    const octx = outCanvas.getContext('2d');
    const outImg = octx.createImageData(SPRITE_W, SPRITE_H);
    const out = outImg.data;

    // Đẩy thành khối theo chiều sâu vừa phải (16px) để giữ các lỗ chữ luôn thông thoáng
    for (let d = CLAY_EXTRUDE; d >= 1; d--) {
      const ao = 1.0 - 0.24 * (d / CLAY_EXTRUDE);
      const shoulderBlend = d <= 2 ? (1 - d / 3) * 0.28 : 0;

      for (let y = 2; y < SPRITE_H - 2 - d; y++) {
        const rowOff = y * SPRITE_W;
        const dstOff = (y + d) * SPRITE_W;

        for (let x = 2; x < SPRITE_W - 2; x++) {
          const idx = rowOff + x;
          const a = rawAlpha[idx] / 255;
          if (a <= 0.02) continue;

          // Pháp tuyến ngang hướng ra ngoài mép chữ để phân tách mặt sáng trái / tối phải
          const gx = smoothAlpha[idx + 2] - smoothAlpha[idx - 2];
          const gy = smoothAlpha[idx + SPRITE_W * 2] - smoothAlpha[idx - SPRITE_W * 2];
          const len = Math.hypot(gx, gy) || 1;
          const nx = -gx / len;
          const ny = -gy / len;

          const wallLight = Math.max(0, Math.min(1, 0.5 + 0.5 * (nx * -0.86 + ny * 0.34)));
          let col = mix(P.textRight, P.textLeft, wallLight);
          if (shoulderBlend > 0) {
            col = mix(col, P.textTop, shoulderBlend);
          }

          const r = col[0] * ao;
          const g = col[1] * ao;
          const b = col[2] * ao;

          const p = (dstOff + x) * 4;
          const invA = 1 - a;
          out[p]     = r * a + out[p] * invA;
          out[p + 1] = g * a + out[p + 1] * invA;
          out[p + 2] = b * a + out[p + 2] * invA;
          out[p + 3] = Math.min(255, a * 255 + out[p + 3] * invA);
        }
      }
    }

    // Phủ mặt trên dạng clay bo cạnh tinh tế với viền sáng sắc nét ở mép trên-trái
    for (let y = 2; y < SPRITE_H - 2; y++) {
      const rowOff = y * SPRITE_W;
      for (let x = 2; x < SPRITE_W - 2; x++) {
        const idx = rowOff + x;
        const a = rawAlpha[idx] / 255;
        if (a <= 0.01) continue;

        const bNorm = smoothAlpha[idx] / 255;
        const gx = (smoothAlpha[idx + 2] - smoothAlpha[idx - 2]) / 255;
        const gy = (smoothAlpha[idx + SPRITE_W * 2] - smoothAlpha[idx - SPRITE_W * 2]) / 255;

        // Độ bo vát tập trung sát mép chữ để mặt chữ phẳng, sáng và dễ đọc
        const edgeCurve = Math.max(0, 0.84 - bNorm) * 2.6;
        const gLen = Math.hypot(gx, gy) || 1;
        const nx3 = (-gx / gLen) * edgeCurve;
        const ny3 = (-gy / gLen) * edgeCurve;
        const nz3 = 1.0;
        const nLen = Math.hypot(nx3, ny3, nz3);

        const ndotl = (nx3 * -0.58 + ny3 * -0.52 + nz3 * 0.84) / nLen;
        let topCol = P.textTop;

        if (ndotl > 0.77) {
          const hi = Math.min(1, (ndotl - 0.77) / 0.22);
          topCol = mix(P.textTop, P.textRim, hi * 0.78);
        } else if (ndotl < 0.70) {
          const lo = Math.min(1, (0.70 - ndotl) / 0.35);
          topCol = mix(P.textTop, P.textLeft, lo * 0.48);
        }

        const p = idx * 4;
        const invA = 1 - a;
        out[p]     = topCol[0] * a + out[p] * invA;
        out[p + 1] = topCol[1] * a + out[p + 1] * invA;
        out[p + 2] = topCol[2] * a + out[p + 2] * invA;
        out[p + 3] = Math.min(255, a * 255 + out[p + 3] * invA);
      }
    }

    octx.putImageData(outImg, 0, 0);
    claySprite = outCanvas;

    // 4. Tạo bóng đổ mềm đồng dạng trên mặt sóng
    const shCanvas = document.createElement('canvas');
    shCanvas.width = SPRITE_W;
    shCanvas.height = SPRITE_H;
    const sctx = shCanvas.getContext('2d');
    const shImg = sctx.createImageData(SPRITE_W, SPRITE_H);
    const shOut = shImg.data;
    const isDark = P === PALETTES.dark;
    const shR = isDark ? 0 : 35;
    const shG = isDark ? 0 : 18;
    const shB = isDark ? 0 : 18;
    const shMaxA = isDark ? 0.56 : 0.14;

    for (let i = 0; i < smoothAlpha.length; i++) {
      const sa = (smoothAlpha[i] / 255) * shMaxA;
      if (sa <= 0.002) continue;
      const p = i * 4;
      shOut[p]     = shR;
      shOut[p + 1] = shG;
      shOut[p + 2] = shB;
      shOut[p + 3] = sa * 255;
    }
    sctx.putImageData(shImg, 0, 0);
    shadowSprite = shCanvas;
    bakedPaletteRef = P;
  }

  // Đúng 5 khối lập phương dấu "?" phát sáng nằm rải rác khắp không gian màn hình
  const SCATTERED_QUESTION_CUBES = [
    { sx: -0.35, sy: -0.32, size: 0.74, phase: 0.4 }, // Góc trên bên trái
    { sx:  0.34, sy: -0.30, size: 0.78, phase: 1.7 }, // Góc trên bên phải
    { sx: -0.39, sy:  0.07, size: 0.68, phase: 2.9 }, // Rìa giữa bên trái
    { sx: -0.28, sy:  0.35, size: 0.76, phase: 4.1 }, // Góc dưới bên trái
    { sx:  0.33, sy:  0.33, size: 0.80, phase: 5.3 }  // Góc dưới bên phải
  ];

  // 3 khối lập phương ép viền rải rác ở các khoảng trống xa tâm
  const SCATTERED_BEVEL_CUBES = [
    { sx: -0.08, sy: -0.38, size: 0.70, phase: 1.1 }, // Phía trên xa
    { sx:  0.40, sy:  0.03, size: 0.66, phase: 2.5 }, // Rìa giữa bên phải
    { sx:  0.08, sy:  0.38, size: 0.72, phase: 3.9 }  // Phía dưới xa
  ];

  // Hàm tính chiều cao sóng tại bất kỳ tọa độ (col, row) nào
  function getWaveHeight(col, row, t, baseH, amp) {
    const wave = Math.sin(col * 0.52 + row * 0.38 - t * 1.05);
    const hn = wave * 0.5 + 0.5;
    return { hn: hn, h: baseH + hn * amp };
  }

  // Vẽ bóng đổ hình thoi mềm trên mặt sóng bên dưới vật thể trôi nổi
  function drawIsoShadow(cx, cy, tw, alphaScale, shadowFill) {
    const sw = tw * alphaScale;
    const sh = sw * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy - sh);
    ctx.lineTo(cx + sw, cy);
    ctx.lineTo(cx, cy + sh);
    ctx.lineTo(cx - sw, cy);
    ctx.closePath();
    ctx.fillStyle = shadowFill;
    ctx.fill();
  }

  // Vẽ nét dấu "?" chuẩn trong không gian mặt phẳng đơn vị [0, 1] x [0, 1]
  function traceQuestionGlyph() {
    ctx.beginPath();
    // Phần móc cong phía trên của dấu ?
    ctx.moveTo(0.35, 0.34);
    ctx.bezierCurveTo(0.35, 0.19, 0.66, 0.19, 0.66, 0.35);
    ctx.bezierCurveTo(0.66, 0.46, 0.50, 0.49, 0.50, 0.61);
    ctx.stroke();

    // Dấu chấm tròn phía dưới của dấu ?
    ctx.beginPath();
    ctx.arc(0.50, 0.77, 0.055, 0, Math.PI * 2);
    ctx.fill();
  }

  // Vẽ khối lập phương có mặt là dấu "?" phát sáng
  function drawQuestionCube(cx, groundY, floatZ, s, h, t, phase, P) {
    const hs = s * 0.5;
    const cy = groundY - floatZ;
    const ty = cy - h;
    const pulse = 0.78 + 0.22 * Math.sin(t * 2.8 + phase);

    // 1. Bóng đổ trên mặt sóng bên dưới
    drawIsoShadow(cx, groundY, s * 0.92, 0.95 - pulse * 0.06, P.shadowFill);

    // 2. Thân khối lập phương
    const cTop = rgb(mix(P.propTop, P.crest, 0.16 * pulse));
    const cLeft = rgb(mix(P.propLeft, P.crest, 0.10 * pulse));
    const cRight = rgb(mix(P.propRight, P.crest, 0.06 * pulse));
    const cRim = rgb(mix(P.propRim, P.crest, 0.32 * pulse));
    drawCube(cx, cy, s, h, cTop, cLeft, cRight, cRim);

    // 3. Khung viền âm & Dấu "?" phát sáng chiếu đúng góc phối cảnh 3 mặt
    const glowBlur = (10 + 7 * pulse) * DPR;

    // -- Mặt trái --
    ctx.save();
    ctx.transform(s, hs, 0, h, cx - s, ty);
    ctx.strokeStyle = rgba(P.bevelAccent, 0.42 + 0.2 * pulse);
    ctx.lineWidth = 0.045;
    ctx.strokeRect(0.14, 0.14, 0.72, 0.72);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = P.qGlow;
    ctx.shadowBlur = glowBlur;
    ctx.strokeStyle = P.qGlow;
    ctx.fillStyle = P.qGlow;
    ctx.lineWidth = 0.13;
    traceQuestionGlyph();

    // Lõi sáng trắng/hồng rực bên trong dấu ?
    ctx.shadowBlur = glowBlur * 0.45;
    ctx.strokeStyle = P.qCore;
    ctx.fillStyle = P.qCore;
    ctx.lineWidth = 0.075;
    traceQuestionGlyph();
    ctx.restore();

    // -- Mặt phải --
    ctx.save();
    ctx.transform(s, -hs, 0, h, cx, ty + hs);
    ctx.strokeStyle = rgba(P.bevelAccent, 0.32 + 0.18 * pulse);
    ctx.lineWidth = 0.045;
    ctx.strokeRect(0.14, 0.14, 0.72, 0.72);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = P.qGlow;
    ctx.shadowBlur = glowBlur;
    ctx.strokeStyle = P.qGlow;
    ctx.fillStyle = P.qGlow;
    ctx.lineWidth = 0.13;
    traceQuestionGlyph();

    ctx.shadowBlur = glowBlur * 0.45;
    ctx.strokeStyle = P.qCore;
    ctx.fillStyle = P.qCore;
    ctx.lineWidth = 0.075;
    traceQuestionGlyph();
    ctx.restore();

    // -- Mặt trên (biểu tượng ? phát sáng nhẹ nằm phẳng trên nắp khối) --
    ctx.save();
    ctx.transform(s, hs, -s, hs, cx, ty - hs);
    ctx.strokeStyle = rgba(P.bevelAccent, 0.38 + 0.22 * pulse);
    ctx.lineWidth = 0.045;
    ctx.strokeRect(0.15, 0.15, 0.70, 0.70);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = P.qGlow;
    ctx.shadowBlur = glowBlur * 0.85;
    ctx.strokeStyle = P.qCore;
    ctx.fillStyle = P.qCore;
    ctx.lineWidth = 0.095;
    traceQuestionGlyph();
    ctx.restore();
  }

  // Vẽ khối lập phương được ép viền (beveled / inset-framed cube)
  function drawBeveledCube(cx, groundY, floatZ, s, h, t, phase, P) {
    const hs = s * 0.5;
    const cy = groundY - floatZ;
    const ty = cy - h;
    const shimmer = 0.5 + 0.5 * Math.sin(t * 2.0 + phase);

    // 1. Bóng đổ trên mặt sóng bên dưới
    drawIsoShadow(cx, groundY, s * 0.90, 0.92 - shimmer * 0.05, P.shadowFill);

    // 2. Thân khối ngoài
    const cTop = rgb(P.propTop);
    const cLeft = rgb(P.propLeft);
    const cRight = rgb(P.propRight);
    const cRim = rgb(mix(P.propRim, P.crest, 0.22 * shimmer));
    drawCube(cx, cy, s, h, cTop, cLeft, cRight, cRim);

    // 3. Ép viền trên mặt trên (khung nổi ngoài + lòng chìm bên trong + vát mép 4 cạnh)
    const inset = 0.64;
    const si = s * inset;
    const hsi = hs * inset;

    // 4 vát mép nối khung ngoài vào mặt ép chìm
    // Vát trên-trái (khuất sáng -> tối hơn)
    ctx.beginPath();
    ctx.moveTo(cx - s, ty);
    ctx.lineTo(cx, ty - hs);
    ctx.lineTo(cx, ty - hsi);
    ctx.lineTo(cx - si, ty);
    ctx.closePath();
    ctx.fillStyle = rgb(P.propRight);
    ctx.fill();

    // Vát trên-phải (khuất sáng -> tối vừa)
    ctx.beginPath();
    ctx.moveTo(cx, ty - hs);
    ctx.lineTo(cx + s, ty);
    ctx.lineTo(cx + si, ty);
    ctx.lineTo(cx, ty - hsi);
    ctx.closePath();
    ctx.fillStyle = rgb(P.propLeft);
    ctx.fill();

    // Vát dưới-trái (hứng sáng -> sáng)
    ctx.beginPath();
    ctx.moveTo(cx - s, ty);
    ctx.lineTo(cx, ty + hs);
    ctx.lineTo(cx, ty + hsi);
    ctx.lineTo(cx - si, ty);
    ctx.closePath();
    ctx.fillStyle = rgb(P.propRim);
    ctx.fill();

    // Vát dưới-phải (hứng sáng nhẹ)
    ctx.beginPath();
    ctx.moveTo(cx + s, ty);
    ctx.lineTo(cx, ty + hs);
    ctx.lineTo(cx, ty + hsi);
    ctx.lineTo(cx + si, ty);
    ctx.closePath();
    ctx.fillStyle = rgb(P.propTop);
    ctx.fill();

    // Lòng mặt ép chìm ở giữa + đường chỉ viền đỏ mảnh
    ctx.beginPath();
    ctx.moveTo(cx, ty - hsi);
    ctx.lineTo(cx + si, ty);
    ctx.lineTo(cx, ty + hsi);
    ctx.lineTo(cx - si, ty);
    ctx.closePath();
    ctx.fillStyle = rgb(P.bevelInset);
    ctx.fill();
    ctx.strokeStyle = rgba(P.bevelAccent, 0.45 + 0.25 * shimmer);
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // 4. Ép viền trên mặt bên trái
    ctx.save();
    ctx.transform(s, hs, 0, h, cx - s, ty);
    ctx.fillStyle = rgb(mix(P.propLeft, P.propRight, 0.45));
    ctx.fillRect(0.18, 0.18, 0.64, 0.64);
    ctx.strokeStyle = rgba(P.bevelAccent, 0.35 + 0.2 * shimmer);
    ctx.lineWidth = 0.045;
    ctx.strokeRect(0.18, 0.18, 0.64, 0.64);
    // Viền sáng cạnh dưới-phải của khung ép
    ctx.beginPath();
    ctx.moveTo(0.18, 0.82);
    ctx.lineTo(0.82, 0.82);
    ctx.lineTo(0.82, 0.18);
    ctx.strokeStyle = rgba(P.propRim, 0.55);
    ctx.lineWidth = 0.035;
    ctx.stroke();
    ctx.restore();

    // 5. Ép viền trên mặt bên phải
    ctx.save();
    ctx.transform(s, -hs, 0, h, cx, ty + hs);
    ctx.fillStyle = rgb(mix(P.propRight, [0, 0, 0], 0.15));
    ctx.fillRect(0.18, 0.18, 0.64, 0.64);
    ctx.strokeStyle = rgba(P.bevelAccent, 0.28 + 0.18 * shimmer);
    ctx.lineWidth = 0.045;
    ctx.strokeRect(0.18, 0.18, 0.64, 0.64);
    ctx.beginPath();
    ctx.moveTo(0.18, 0.82);
    ctx.lineTo(0.82, 0.82);
    ctx.lineTo(0.82, 0.18);
    ctx.strokeStyle = rgba(P.propRim, 0.35);
    ctx.lineWidth = 0.035;
    ctx.stroke();
    ctx.restore();
  }

  // Vẽ khối chữ 3D clay liền mạch "AnsAsk Web" trôi nổi trên mặt sóng
  function drawIsometricBrandText(originX, originY, tw, t, baseH, amp, P) {
    if (bakedPaletteRef !== P || !claySprite || !shadowSprite) {
      bakeClayTextSprites(P);
    }

    const centerWave = getWaveHeight(0, 0, t, baseH, amp);
    const bob = Math.sin(t * 1.65) * (tw * 0.085);
    const hoverZ = centerWave.h + tw * 0.56 + bob;

    // Co giãn tự động theo chiều rộng sân khấu để chữ luôn cân đối
    const targetSpan = Math.min(W * 0.78, tw * 7.6);
    const scale = targetSpan / 760;
    const drawW = SPRITE_W * scale;
    const drawH = SPRITE_H * scale;

    // 1. Bóng đổ mềm trên mặt sóng bên dưới khối chữ
    const shCenterX = originX;
    const shCenterY = originY - centerWave.h + (SPRITE_H * 0.03 * scale);
    ctx.drawImage(
      shadowSprite,
      shCenterX - drawW * 0.5,
      shCenterY - drawH * 0.47,
      drawW,
      drawH
    );

    // 2. Khối chữ 3D clay liền trôi nổi phía trên
    const textCenterX = originX;
    const textCenterY = originY - hoverZ;
    ctx.drawImage(
      claySprite,
      textCenterX - drawW * 0.5,
      textCenterY - drawH * 0.47,
      drawW,
      drawH
    );
  }

  let startTime = 0;

  function render(now) {
    if (!startTime) startTime = now;
    const t = (now - startTime) * 0.001;
    const P = document.documentElement.classList.contains('dark') ? PALETTES.dark : PALETTES.light;

    ctx.fillStyle = rgb(P.bg);
    ctx.fillRect(0, 0, W, H);
    if (W < 20 || H < 20) return;

    pointer.x += (pointer.tx - pointer.x) * 0.04;
    pointer.y += (pointer.ty - pointer.y) * 0.04;

    // Kích thước mỗi ô gạch isometric
    const tw = Math.max(66, Math.min(108, W / 12));
    const hh = tw * 0.5;
    const baseH = tw * 0.16;
    const amp = tw * 0.46;
    const gap = 0.93;

    // Tâm lưới nằm giữa màn hình + hiệu ứng parallax nhẹ theo chuột
    const originX = W * 0.5 + pointer.x * 20;
    const originY = H * 0.5 + pointer.y * 14;

    // Chiếu ngược 4 góc màn hình (kèm vùng đệm) sang tọa độ (col, row)
    // để phủ kín toàn bộ màn hình 100%, không bị khuyết góc trên
    const padX = tw * 2.5;
    const padY = tw * 3.5;
    const corners = [
      [-padX, -padY],
      [W + padX, -padY],
      [-padX, H + padY],
      [W + padX, H + padY]
    ];

    let minCol = Infinity;
    let maxCol = -Infinity;
    let minRow = Infinity;
    let maxRow = -Infinity;

    for (let i = 0; i < corners.length; i++) {
      const u = (corners[i][0] - originX) / tw;
      const v = (corners[i][1] - originY) / hh;
      const c = (u + v) * 0.5;
      const r = (v - u) * 0.5;
      if (c < minCol) minCol = c;
      if (c > maxCol) maxCol = c;
      if (r < minRow) minRow = r;
      if (r > maxRow) maxRow = r;
    }

    minCol = Math.floor(minCol) - 1;
    maxCol = Math.ceil(maxCol) + 1;
    minRow = Math.floor(minRow) - 1;
    maxRow = Math.ceil(maxRow) + 1;

    const minD = minCol + minRow;
    const maxD = maxCol + maxRow;
    const bgC = P.bg;

    // 1. Vẽ nền sóng 3D isometric từ xa đến gần (d = col + row tăng dần)
    for (let d = minD; d <= maxD; d++) {
      const r0 = Math.max(minRow, d - maxCol);
      const r1 = Math.min(maxRow, d - minCol);

      for (let row = r0; row <= r1; row++) {
        const col = d - row;
        const x = originX + (col - row) * tw;
        const y = originY + (col + row) * hh;

        if (x < -tw * 2.5 || x > W + tw * 2.5 || y < -tw * 3 || y > H + tw * 3.5) {
          continue;
        }

        const wInfo = getWaveHeight(col, row, t, baseH, amp);
        const hn = wInfo.hn;
        const h = wInfo.h;

        // Sương mù nhẹ dần về phía xa (trên cùng màn hình)
        const screenYNorm = Math.max(0, Math.min(1, y / H));
        const toBg = Math.pow(1 - screenYNorm, 2.2) * P.fogAmt;

        // Điểm nhấn đỏ rực ở đỉnh sóng
        const tint = Math.pow(hn, 3) * P.crestAmt;

        const cTop = rgb(mix(mix(P.top, P.crest, tint), bgC, toBg));
        const cLeft = rgb(mix(mix(P.left, P.crest, tint * 0.68), bgC, toBg));
        const cRight = rgb(mix(mix(P.right, P.crest, tint * 0.42), bgC, toBg));
        const cRim = rgb(mix(mix(P.rim, P.crest, tint * 0.8), bgC, toBg));

        drawCube(x, y, tw * gap, h, cTop, cLeft, cRight, cRim);
      }
    }

    // 2. Gom cụm chữ 3D clay cùng 5 khối "?" rải rác khắp màn hình và các khối ép viền
    const sceneObjects = [
      { kind: 'brand', depth: 0 }
    ];

    for (let i = 0; i < SCATTERED_QUESTION_CUBES.length; i++) {
      const q = SCATTERED_QUESTION_CUBES[i];
      const u = (q.sx * W) / tw;
      const v = (q.sy * H) / hh;
      const c = (u + v) * 0.5;
      const r = (v - u) * 0.5;
      sceneObjects.push({
        kind: 'question',
        col: c,
        row: r,
        size: q.size,
        phase: q.phase,
        depth: c + r
      });
    }

    for (let i = 0; i < SCATTERED_BEVEL_CUBES.length; i++) {
      const b = SCATTERED_BEVEL_CUBES[i];
      const u = (b.sx * W) / tw;
      const v = (b.sy * H) / hh;
      const c = (u + v) * 0.5;
      const r = (v - u) * 0.5;
      sceneObjects.push({
        kind: 'bevel',
        col: c,
        row: r,
        size: b.size,
        phase: b.phase,
        depth: c + r
      });
    }

    sceneObjects.sort(function (a, b) {
      return a.depth - b.depth;
    });

    for (let i = 0; i < sceneObjects.length; i++) {
      const obj = sceneObjects[i];
      if (obj.kind === 'brand') {
        drawIsometricBrandText(originX, originY, tw, t, baseH, amp, P);
      } else {
        const px = originX + (obj.col - obj.row) * tw;
        const py = originY + (obj.col + obj.row) * hh;
        const waveAtProp = getWaveHeight(obj.col, obj.row, t, baseH, amp);
        const cubeSize = tw * gap * obj.size;
        const cubeHeight = cubeSize * 0.92;
        const bob = Math.sin(t * 2.1 + obj.phase) * (tw * 0.11);
        const floatZ = waveAtProp.h + tw * 0.44 + bob;

        if (obj.kind === 'question') {
          drawQuestionCube(px, py, floatZ, cubeSize, cubeHeight, t, obj.phase, P);
        } else {
          drawBeveledCube(px, py, floatZ, cubeSize, cubeHeight, t, obj.phase, P);
        }
      }
    }

  }

  let frame;
  let stopped = false;
  let drawable = false;
  function tick(now) {
    frame = undefined;
    if (!drawable) return;
    render(now);
    if (!canvas.hasAttribute('data-rendered')) canvas.setAttribute('data-rendered', '');
    frame = requestAnimationFrame(tick);
  }

  function measure() {
    resize();
    drawable = W >= 20 && H >= 20;
    if (drawable && frame === undefined) frame = requestAnimationFrame(tick);
  }

  function move(event) {
    pointer.tx = (event.clientX / window.innerWidth - 0.5) * 2;
    pointer.ty = (event.clientY / window.innerHeight - 0.5) * 2;
  }

  function leave() {
    pointer.tx = 0;
    pointer.ty = 0;
  }

  const observer = new ResizeObserver(measure);
  observer.observe(canvas);
  window.addEventListener('pointermove', move, { passive: true });
  document.documentElement.addEventListener('pointerleave', leave);
  const rebake = () => {
    if (!stopped) bakedPaletteRef = null;
  };
  document.fonts?.load("700 116px 'Quicksand'").then(rebake).catch(() => {});
  document.fonts?.ready?.then(rebake).catch(() => {});
  measure();

  return () => {
    stopped = true;
    observer.disconnect();
    canvas.removeAttribute('data-rendered');
    if (frame !== undefined) cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', move);
    document.documentElement.removeEventListener('pointerleave', leave);
  };
}
