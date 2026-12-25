// Marks that a kind and its models draw alike.

import { at, overlay, wedge } from "./kit.js";

// The stroke class for a climate phase.
export const tone = (state) => (state.phase === "cooling" ? "hp-cool" : state.phase === "heating" || state.phase === "preheating" ? "hp-warm" : "hp-acc");

// The part of the room a camera sees, starting at depth y.
export const cameraView = (env, state, [w, d], y) => overlay(env, at(0, y, wedge(Math.max(w, d) * 4.5, 70, state.running ? "hp-field" : "hp-field hp-faint")));
