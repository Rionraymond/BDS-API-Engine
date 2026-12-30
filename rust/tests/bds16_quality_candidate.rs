//! OSR128 coefficient research using the actual FIR interpolation and
//! reconstruction chain. This is a measurement harness, not a promotion test:
//! candidates remain separate from the encoder's provisional production setting.

use bds_core::dsp::{
    design_interpolator_for_rate, PolyphaseInterpolator, TernaryReconstructor,
};
use bds_core::modulator::{ModulatorConfig, TernaryModulator};

fn render_and_measure(feedback_1: f64, feedback_2: f64, amplitude: f64, bin: usize) -> (f64, f64) {
    const OSR: usize = 128;
    const FRAMES: usize = 4096;
    let input: Vec<f64> = (0..FRAMES)
        .map(|n| amplitude * (2.0 * std::f64::consts::PI * bin as f64 * n as f64
            / FRAMES as f64).sin())
        .collect();

    let design = design_interpolator_for_rate(OSR, 48_000, None, None, 80.0).unwrap();
    let mut interpolator = PolyphaseInterpolator::new(&design.taps, OSR).unwrap();
    let high_rate = interpolator.process(&input).unwrap();

    let mut modulator = TernaryModulator::new(ModulatorConfig {
        name: "BDS16-OSR128-QUALITY-RESEARCH",
        osr: OSR as u16,
        feedback_1,
        feedback_2,
        state_limit: 16.0,
    }).unwrap();
    let symbols = modulator.process(&high_rate).unwrap();
    let stats = modulator.stats().clone();

    let mut reconstructor = TernaryReconstructor::new(&design).unwrap();
    let mut reconstructed = reconstructor.process(&symbols).unwrap().samples;
    reconstructed.extend(reconstructor.flush().unwrap().samples);

    // Both causal FIR stages contribute one group delay. The design aligns
    // each delay to an integer PCM frame, so compare after their sum.
    let delay = (2.0 * design.group_delay_output_samples / OSR as f64).round() as usize;
    let available = reconstructed.len().saturating_sub(delay).min(FRAMES);
    assert!(available > 128, "insufficient reconstructed frames: {}", reconstructed.len());

    let margin = 32usize.min(available / 4);
    let mut signal_energy = 0.0;
    let mut error_energy = 0.0;
    for i in margin..available - margin {
        let expected = input[i];
        let actual = reconstructed[delay + i];
        signal_energy += expected * expected;
        error_energy += (actual - expected) * (actual - expected);
    }
    let snr_db = 10.0 * (signal_energy / error_energy.max(1e-30)).log10();
    (snr_db, stats.peak_state_1.max(stats.peak_state_2))
}

#[test]
fn bds16_osr128_quality_candidate_screen_is_reproducible() {
    // Candidate family retains a1 + a2 = 1 (a DC zero in the linearized
    // second-order error-feedback model). It deliberately brackets the
    // existing 1.875/-0.875 baseline without changing encoder constants.
    let candidates = [
        ("baseline", 1.875, -0.875),
        ("near-1.90", 1.90, -0.90),
        ("near-1.925", 1.925, -0.925),
        ("near-1.95", 1.95, -0.95),
    ];
    let amplitudes = [0.20, 0.60, 0.90];
    // Coherent tones span low, mid, upper, and near-Nyquist regions at 48 kHz.
    let bins = [20usize, 512, 1024, 1800, 1950];

    for (name, a1, a2) in candidates {
        let mut scores = Vec::new();
        let mut per_bin: Vec<Vec<f64>> = vec![Vec::new(); bins.len()];
        let mut peak = 0.0_f64;
        for amplitude in amplitudes {
            for (bin_index, bin) in bins.iter().copied().enumerate() {
                let (snr, state_peak) = render_and_measure(a1, a2, amplitude, bin);
                assert!(snr.is_finite(), "{name}: non-finite SNR");
                assert!(state_peak.is_finite(), "{name}: non-finite state");
                assert!(state_peak < 16.0, "{name}: state peak {state_peak} exceeded limit");
                scores.push(snr);
                per_bin[bin_index].push(snr);
                peak = peak.max(state_peak);
            }
        }
        let mean_snr = scores.iter().sum::<f64>() / scores.len() as f64;
        let min_snr = scores.iter().copied().fold(f64::INFINITY, f64::min);
        let by_frequency = bins.iter().zip(per_bin.iter()).map(|(bin, values)| {
            let mean = values.iter().sum::<f64>() / values.len() as f64;
            let min = values.iter().copied().fold(f64::INFINITY, f64::min);
            format!("{}Hz:{:.2}/{:.2}dB", *bin as f64 * 48_000.0 / FRAMES as f64, mean, min)
        }).collect::<Vec<_>>().join(",");
        eprintln!(
            "BDS16_OSR128 candidate={name} a1={a1:.6} a2={a2:.6} mean_snr_db={mean_snr:.3} min_snr_db={min_snr:.3} peak_state={peak:.6} by_frequency=[{by_frequency}]"
        );
    }
}
