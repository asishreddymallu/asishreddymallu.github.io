---
title: Digital Circuits Suite
summary: A browser suite for digital logic, with Boolean minimisation, 18 combinational circuits, 7-segment synthesis and a logic playground.
stack: [TypeScript, esbuild, Vitest, Python, FastAPI, Gemini API]
year: 2026
order: 2
repo: https://github.com/asishreddymallu/DigitalCircuits
demo: https://asishreddymallu.github.io/DigitalCircuits/
sticker: { label: Logic, accent: lamp }
---

Four front-end apps share one TypeScript library for Boolean ASTs, parsing and
Quine-McCluskey minimisation.

- **Boolean Logic Solver:** expression or word problem to truth table, canonical SOP and POS,
  minimisation, Karnaugh map and AND/OR/NOT, NAND-only and NOR-only circuits, with Verilog, C
  and LaTeX export.
- **Combinational Circuits Simulator:** 18 standard circuits (adders, multiplexers, decoders,
  comparators) with live SVG schematics and timing diagrams.
- **7-Segment Display Simulator:** BCD and hex decoders with K-maps and generated Verilog.
- **Digital Logic Playground:** drag-and-drop design with 14 gate types and live simulation.

Word problems go to a FastAPI backend that asks Gemini for minterms, then checks the answer
deterministically, so the model never decides the result on its own.
