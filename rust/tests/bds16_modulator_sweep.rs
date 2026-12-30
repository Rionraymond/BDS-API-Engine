//! Reproducible OSR128 EF2 coefficient sweep.
//!
//! This is a bounded-state screening test, not an audio-fidelity qualification.
//! It deliberately keeps the candidate coefficients separate from the shipped
//! BDS16 provisional configuration so later spectral tests can compare them.
use bds_core::modulator::{ModulatorConfig, TernaryModulator};

fn stimuli() -> Vec<(&'static str, Vec<f64>)> {
    let n = 65_536usize;
    let silence = vec![0.0; n];
    let dc = vec![0.25; n];
    let low_tone = (0..n)
        .map(|i| 0.9 * (2.0 * std::f64::consts::PI * i as f64 / 8192.0).sin())
        .collect();
    let upper_tone = (0..n)
        .map(|i| 0.9 * (2.0 * std::f64::consts::PI * i as f64 / 256.0).sin())
        .collect();
    let mut state = 0x1234_5678u32;
    let noise = (0..n).map(|_| {
        state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        ((state >> 8) as f64 / 16_777_216.0) * 1.8 - 0.9
    }).collect();
    vec![
        ("silence", silence),
        ("dc-0.25", dc),
        ("low-tone", low_tone),
        ("upper-tone", upper_tone),
        ("deterministic-noise", noise),
    ]
}

#[test]
fn bds16_osr128_ef2_candidate_sweep_has_bounded_state() {
    // Each pair preserves a1 + a2 = 1.0. These are research candidates,
    // not claims of an optimal noise-transfer function.
    let candidates = [
        (1.75, -0.75),
        (1.8125, -0.8125),
        (1.875, -0.875), // current provisional BDS16 setting
        (1.9375, -0.9375),
        (2.0, -1.0),
    ];
    for (a1, a2) in candidates {
        for (name, input) in stimuli() {
            let config = ModulatorConfig {
                name: "BDS16-EF2-SWEEP",
                osr: 128,
                feedback_1: a1,
                feedback_2: a2,
                state_limit: 16.0,
            };
            let mut modulator = TernaryModulator::new(config).unwrap();
            let symbols = modulator.process(&input)
                .unwrap_or_else(|e| panic!("candidate ({a1}, {a2}), {name}: {e}"));
            let stats = modulator.stats();
            assert_eq!(symbols.len(), input.len());
            assert_eq!(stats.symbols_processed, input.len() as u64);
            assert_eq!(stats.overload_count, 0,
                "candidate ({a1}, {a2}) overloaded on {name}; peak states=({}, {})",
                stats.peak_state_1, stats.peak_state_2);
            assert!(stats.peak_state_1.is_finite() && stats.peak_state_2.is_finite());
            assert!(stats.peak_state_1.max(stats.peak_state_2) < 8.0,
                "candidate ({a1}, {a2}) has insufficient state margin on {name}: ({}, {})",
                stats.peak_state_1, stats.peak_state_2);
        }
    }
}

#[test]
fn bds16_osr128_candidate_processing_is_chunk_boundary_invariant() {
    let input: Vec<f64> = (0..32_771)
        .map(|i| 0.72 * (2.0 * std::f64::consts::PI * i as f64 / 997.0).sin())
        .collect();
    let config = ModulatorConfig {
        name: "BDS16-EF2-SWEEP",
        osr: 128,
        feedback_1: 1.875,
        feedback_2: -0.875,
        state_limit: 16.0,
    };
    let mut whole = TernaryModulator::new(config).unwrap();
    let expected = whole.process(&input).unwrap();

    let mut chunked = TernaryModulator::new(config).unwrap();
    let mut actual = Vec::with_capacity(input.len());
    for chunk in input.chunks(257) {
        actual.extend(chunked.process(chunk).unwrap());
    }
    assert_eq!(actual, expected);
    assert_eq!(chunked.stats(), whole.stats());
}
