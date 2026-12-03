# Performance Optimization Playbook

1. **Measure baseline first:** Capture reproducible latency, memory, throughput, or bundle numbers before changing any code. Never optimize on intuition alone.
2. **Identify one bottleneck:** Profile or inspect the hot path to name the exact bottleneck and predicted gain.
3. **Apply minimal targeted change:** Change one variable at a time so impact is attributable.
4. **Re-measure & compare:** Run the exact same benchmark under matching conditions and report a before/after delta table.
5. **Revert non-wins:** If the change produces no measurable improvement or adds complexity without clear payoff, revert it immediately.
