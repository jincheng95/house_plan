// Built-in parts of the house that sit on the plan like items.

import { g, rect, centredRect, circle, line, path, moveTo, lineTo, quadTo, at } from "./kit.js";
import { boxes } from "./iso.js";

const RISE = 190;

export const stairs = {
  top(item) {
    const [w, d] = item.size;
    const hw = w / 2;
    const hd = d / 2;
    const count = Math.max(3, Math.round(d / 270));
    const treads = [];
    for (let i = 1; i < count; i += 1) treads.push(line(-hw, -hd + (d * i) / count, hw, -hd + (d * i) / count, "hp-d"));
    const tip = -hd + d * 0.1;
    const head = Math.min(w * 0.16, 130);
    return g(
      null,
      centredRect(w, d, 0, "hp-w"),
      treads,
      circle(0, hd - d * 0.07, head * 0.3, "hp-k"),
      path(moveTo(0, hd - d * 0.07) + lineTo(0, tip) + moveTo(-head, tip + head) + lineTo(0, tip) + lineTo(head, tip + head), "hp-l hp-thick"),
    );
  },

  // Climbs from the +y end to the -y end.
  iso(item, state, env) {
    const [w, d, h] = item.size;
    const count = Math.max(3, Math.round(h / RISE));
    const run = d / count;
    const list = [];
    for (let i = 0; i < count; i += 1) {
      const y1 = d / 2 - run * i;
      list.push([[-w / 2, y1 - run, 0], [w / 2, y1, (h * (i + 1)) / count], i % 2 ? "hp-b1" : "hp-w"]);
    }
    return g(null, boxes(env, list));
  },
};

const flame = (r) => moveTo(0, r * 0.6) + quadTo(-r * 0.8, r * 0.5, -r * 0.45, -r * 0.2) + quadTo(-r * 0.1, -r * 0.1, 0, -r) + quadTo(r * 0.1, -r * 0.1, r * 0.45, -r * 0.2) + quadTo(r * 0.8, r * 0.5, 0, r * 0.6) + "Z";

export const fireplace = {
  top(item, state) {
    const [w, d] = item.size;
    const hd = d / 2;
    const bw = w * 0.56;
    const bh = d * 0.7;
    const r = Math.min(bh * 0.42, bw * 0.16);
    const lit = state.on || state.running;
    const flames = [-1, 0, 1].map((i) => at(i * r * 1.3, hd - bh * 0.42, g(lit ? `hp-flicker hp-n${i + 1}` : null, path(flame(i ? r * 0.8 : r), lit ? "hp-warm-f" : "hp-d"))));
    return g(
      null,
      centredRect(w, d, 10, "hp-b3"),
      rect(-bw / 2, hd - bh, bw, bh, 12, lit ? "hp-w hp-warm" : "hp-w"),
      lit ? flames : line(-bw * 0.3, hd - bh * 0.3, bw * 0.3, hd - bh * 0.3, "hp-l hp-thick"),
      line(-w / 2, hd, w / 2, hd, "hp-l hp-thick"),
    );
  },
};

export const column = {
  top(item) {
    const [w, d] = item.size;
    return g(null, centredRect(w, d, 0, "hp-b3"), circle(0, 0, Math.min(w, d) * 0.36, "hp-d"));
  },
};

export const closet = {
  top(item) {
    const [w, d] = item.size;
    const hw = w / 2;
    const hd = d / 2;
    const hangers = [];
    for (let x = -hw + 110; x < hw - 80; x += 120) hangers.push(line(x - 16, -d * 0.26, x + 16, d * 0.2, "hp-d"));
    const fold = d * 0.16;
    return g(
      null,
      centredRect(w, d, 0, "hp-w"),
      line(-hw, -hd + d * 0.2, hw, -hd + d * 0.2, "hp-d"),
      hangers,
      line(-hw + 30, -d * 0.03, hw - 30, -d * 0.03, "hp-l hp-dash"),
      path(moveTo(-hw, hd) + lineTo(-hw / 2, hd - fold) + lineTo(0, hd) + lineTo(hw / 2, hd - fold) + lineTo(hw, hd), "hp-l hp-thick"),
    );
  },
};
