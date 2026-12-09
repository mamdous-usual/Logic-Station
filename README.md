# Logic Station

A dark-themed digital logic workbench in plain HTML, CSS and JavaScript. No runtime dependencies, no build step, no server code.

## Features

- AND, OR, NOT, XOR, NAND, NOR, XNOR gates, switches, lamps, clock, SR latch, D flip-flop
- Wire by dragging, by clicking two pins, or from menus in the Selection panel
- Live evaluation with distinct 0, 1 and unknown states
- Gate and whole-circuit truth tables, Boolean expressions, signal path highlighting
- Undo, redo, delete, reset inputs, clear
- Examples: basic gates, XOR from NAND, half adder, full adder, 2-to-1 selector, SR latch, 2-bit counter
- Autosave to LocalStorage, JSON import and export
- Mouse, touch (including pinch zoom) and keyboard use

## Layout

    js/core/   gates, circuit model, evaluator, analysis, history, examples (no DOM)
    js/ui/     SVG editor, symbols, side panels
    js/main.js wiring between the two
    tests/     node:test suite for the core

## Behaviour and design notes

- **Order:** components are evaluated in dependency order (Tarjan's strongly connected components).
- **Unknown values:** three-valued logic. An output is known only if the known inputs decide it.
- **Feedback:** gate or SR latch loops are not simulated. They are reported and read as unknown. Feedback through a D flip-flop is allowed.
- **Clocking:** all flip-flops that see a rising edge sample D together, then the circuit settles again. A flip-flop that has only just been connected does not treat an already-high clock as an edge.
- **SR latch:** S=R=1 outputs 0/0, is reported, and leaves the stored bit unknown.
- **Memory:** stored bits start at 0 (real hardware powers up unpredictably). Memory is not saved or exported, and is cleared by reload, undo, redo, import, loading an example or Reset inputs.
- **Wires:** one driver per input; an output may feed many inputs.

## Known limitations

- No propagation delay, timing hazards or glitches; this is a logical, not electrical, model.
- Truth tables cover purely combinational circuits with at most 6 switches.
- At most 200 components. No multi-select, copy/paste or custom sub-circuits.
- Wires are curves and are not routed around parts.
- Undo does not step back through switch flips.

## Circuit file format

    { "format": "logic-station", "version": 1,
      "components": [{ "id": "c1", "type": "INPUT", "x": 0, "y": 0, "label": "A", "value": 0 }],
      "wires": [{ "id": "w1", "from": "c1", "fromPin": 0, "to": "c2", "toPin": 0 }] }
