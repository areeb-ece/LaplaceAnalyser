// What gets refused, and that the refusal says why. Nothing here may come back as a result.
import test from "node:test";
import assert from "node:assert/strict";
import { analyse, evalSignal } from "../js/lib/analyse.js";

const refuse = (input, pattern) => {
  const m = analyse(input);
  assert.equal(m.ok, false, `expected a refusal for ${JSON.stringify(input)}`);
  assert.match(m.message, pattern, m.message);
};
const fn = (fn) => ({ mode: "function", fn });
const rat = (rational) => ({ mode: "rational", rational });
const ode = (ode, ics = []) => ({ mode: "ode", ode, ics });

test("impulses that can't be handled", () => {
  refuse(fn("delta(t)^2"), /Powers of an impulse/);
  refuse(fn("delta(t) delta(t)"), /Two impulses can't be multiplied/);
  refuse(fn("sin(delta(t))"), /can't go inside sin/);
  refuse(fn("e^(delta(t))"), /can't go in a power/);
  refuse(fn("1/delta(t)"), /Dividing by an impulse/);
  refuse(fn("delta(t + 1)"), /before the transform starts/);
  refuse(fn("delta(3)"), /has to be t/);
  refuse(fn("delta'''''(t)"), /too high an order/);
  refuse(fn("delta"), /in brackets/);
  refuse(ode("y'' + delta(t) y = 0"), /plain numbers/);
  refuse(fn("u(t - 1) delta'(t - 1)"), /same instant/);
});

test("functions outside the supported family", () => {
  refuse(fn(""), /nothing to work with/);
  refuse(fn("1/t"), /divide by a number or by a single exponential/);
  refuse(fn("sin(t^2)"), /form a·t \+ b/);
  refuse(fn("e^(t^2)"), /form a·t \+ b/);
  refuse(fn("sqrt(t)"), /sqrt only works on numbers/);
  refuse(fn("t^0.5"), /whole numbers/);
  refuse(fn("tan(t)"), /don't know what "an"|don't know what/);
  refuse(fn("ln(t)"), /don't know what "ln"/);
  refuse(fn("u(-t)"), /switch on as time goes forward/);
  refuse(fn("sin(u(t - 1))"), /step can't go inside sin/);
  refuse(fn("1/u(t - 1)"), /Dividing by a step/);
  refuse(fn("e^(u(t))"), /step can't go in a power/);
  refuse(fn("conv(e^(-t))"), /two signals, separated by a comma/);
  refuse(fn("diff(t, t)"), /takes one thing/);
  refuse(fn("1, 2"), /comma only separates/);
  refuse(fn("u(t) + u(t - 1) + u(t - 2) + u(t - 3) + u(t - 4) + u(t - 5) + u(t - 6)"), /up to 6/);
  refuse(fn("s + 1"), /s is the transform's variable/);
  refuse(fn("y' + y"), /belongs in a differential equation/);
  refuse(fn("0"), /zero function/);
  refuse(fn("sin(t) - sin(t)"), /zero function/);
  refuse(fn("t ="), /not an equation/);
});

test("ambiguous typing is asked about, not guessed", () => {
  refuse(fn("e^-2t"), /can't tell where the power ends/);
  refuse(fn("1/2t"), /ambiguous/);
  refuse(rat("1/s(s+1)"), /ambiguous/);
  refuse(fn("sin t"), /in brackets/);
  refuse(fn("sin^2(t)"), /after the brackets/);
  refuse(fn("(t + 1"), /never closed/);
  refuse(fn("t + 1)"), /no opening/);
  refuse(fn("2 +"), /stops early/);
});

test("the readings that are unambiguous are accepted", () => {
  const at = (text, t) => { const m = analyse(fn(text)); assert.ok(m.ok, m.message); return evalSignal(m, t); };
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
  near(at("e^(-2t)", 0.5), Math.exp(-1));
  near(at("e^-2 t", 0.5), Math.exp(-2) * 0.5);
  near(at("t^2 e^(-t)", 2), 4 * Math.exp(-2));
  near(at("t^2e^(-t)", 2), 4 * Math.exp(-2));
  near(at("2t cos(3t)", 1), 2 * Math.cos(3));
  near(at("3·sin(2t)×e^(−t)", 1), 3 * Math.sin(2) * Math.exp(-1));
  near(at("-t^2", 3), -9);
  near(at("1/2*t", 3), 1.5);
  near(at("1/(2e^(t))", 1), 0.5 * Math.exp(-1));
  near(at("exp(-t)(1+t)", 1), 2 * Math.exp(-1));
  near(at("2e3 t", 1), 2000);
  near(at("STEP(T) * 5", 1), 5);
});

test("transforms that aren't rational functions, or need too high a derivative of δ", () => {
  refuse(rat("s^6/(s+1)"), /5th derivative of an impulse/);
  refuse(rat("s^5"), /5th derivative of an impulse/);
  refuse(rat("e^(2s)/s"), /earlier, before t = 0/);
  refuse(rat("1/e^(-s)"), /would be an advance/);
  refuse(rat("1/(1 - e^(-s))"), /Delay factors can only multiply/);
  refuse(rat("e^(s^2)"), /a number times s/);
  refuse(rat("sin(e^(-s))"), /can only multiply the rest/);
  refuse(rat("1/sqrt(s)"), /ratio of polynomials/);
  refuse(rat("1/s^0.5"), /whole number/);
  refuse(rat("1/(t+1)"), /t is the time variable/);
  refuse(rat("1/0"), /divides by zero/);
  refuse(rat("0/(s+1)"), /zero/);
  refuse(rat("1/(s+1)^13"), /stops at 12/);
});

test("equations this tool doesn't solve", () => {
  refuse(ode("y'' + 4y"), /needs an = sign/);
  refuse(ode("y'' + y^2 = 0"), /non-linear/);
  refuse(ode("y y' = 1"), /non-linear/);
  refuse(ode("y' + sin(y) = 0"), /non-linear/);
  refuse(ode("t y' + y = 0"), /variable-coefficient/);
  refuse(ode("y'/t + y = 0"), /variable-coefficient|divide by a number/);
  refuse(ode("3y = 6"), /no derivative/);
  refuse(ode("t = 2"), /no y/);
  refuse(ode("y' = y'"), /no y/);
  refuse(ode("y'' + y = 0", ["0", "0"]), /y\(t\) = 0/);
  refuse(ode("y' + y = 1/t"), /divide by a number/);
  refuse(ode("y' + y = 1", ["t"]), /y\(0\): .*has to be a number/);
  refuse(ode("y' + y = 1 = 2"), /more than one = sign/);
  refuse(ode("d^2y/dt^3 + y = 0"), /two orders differ/);
});

test("typed numbers in starting values", () => {
  const m = analyse(ode("y' + y = 0", ["1/2"]));
  assert.ok(m.ok, m.message);
  assert.ok(Math.abs(evalSignal(m, 0) - 0.5) < 1e-12);
});

test("nearly coincident poles are refused rather than shown wrong", () => {
  // Far enough apart to be different roots, too close for the arithmetic to separate well.
  const m = analyse(rat("1/((s+1)^4 (s+1.00001)^4)"));
  if (m.ok) {
    // if it is accepted, it must actually be right: compare with the merged 8-fold pole
    const t = 2, want = (t ** 7 * Math.exp(-t)) / 5040;
    assert.ok(Math.abs(evalSignal(m, t) - want) < 1e-3 * want, "accepted but inaccurate");
  } else assert.match(m.message, /too close together/);
});

test("text with more than one meaning comes back with each of them, and each can be used", () => {
  const ask = (input, field) => { const m = analyse(input); assert.equal(m.ok, false); assert.ok(m.readings?.length >= 2, `${input[field]} has readings`); return m.readings; };
  const value = (text, t) => { const m = analyse(fn(text)); assert.ok(m.ok, `${text}: ${m.message}`); return evalSignal(m, t); };
  // e^-2t is e^(-2t) or e^(-2)·t
  const two = ask(fn("e^-2t"), "fn").map((r) => value(r.text, 1.3)).sort((a, b) => a - b), want = [Math.exp(-2.6), Math.exp(-2) * 1.3].sort((a, b) => a - b);
  assert.equal(two.length, 2);
  two.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-12, `${v} against ${want[i]}`));
  // the rest of the text is kept as it was, on both sides
  const more = ask(fn("3 + 2e^-2t + cos(5t)"), "fn");
  for (const r of more) { assert.ok(r.text.startsWith("3 + 2") && r.text.endsWith(" + cos(5t)"), r.text); value(r.text, 1); }
  for (const r of ask(rat("1/s(s+1)"), "rational")) assert.ok(analyse(rat(r.text)).ok || /degree|divide|top/i.test(analyse(rat(r.text)).message), r.text);
  // anything else that is refused offers nothing to choose from
  assert.equal(analyse(fn("ln(t)")).readings ?? null, null);
});
