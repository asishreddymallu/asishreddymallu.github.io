---
title: Atlas
summary: A RISC-V (RV64IMFD) simulator for learning microarchitecture, with live hazard and forwarding views, a cache lab and a profiler.
stack: [C++20, Qt 6, CMake, GoogleTest, Lua]
year: 2026
order: 1
repo: https://github.com/asishreddymallu/Atlas
sticker: { label: RISC-V, accent: screen }
---

You write RV64 assembly (the I, M, F and D extensions) and run it on a single-cycle
processor or on one of four five-stage pipelines, with or without hazard detection and
forwarding. Atlas then shows what the hardware does: the datapath lights the wires each
cycle uses, a timing grid marks stalls and flushes, and the caches fill line by line.

- **Cache Lab:** instruction, L1 data and L2 caches, each configurable, with a live
  set-by-way view and 11 lab presets.
- **Profiler:** CPI, IPC, stall and flush breakdowns, branch mispredictions and the hottest
  loops. Each number is labelled Measured or Modelled.
- **Suggest reordering:** proposes a faster order for independent instructions, offered only
  when a measured run gives the same result in fewer cycles.
- **Tested:** 4,363 GoogleTest tests, plus independent verification sweeps against the RISC-V
  spec, IEEE 754 and a textbook cache model.

Atlas began as a fork of an earlier open-source RISC-V simulator (MIT licence), credited in
the repo's NOTICE file. The reordering scheduler is by Nandan Nihal.
