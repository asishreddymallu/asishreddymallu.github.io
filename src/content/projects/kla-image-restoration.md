---
title: KLA Image Restoration
summary: Team entry for the KLA challenge, a hybrid U-Net and Transformer that denoises and upscales 128×128 inspection images to 256×256.
stack: [Python, PyTorch, NumPy]
year: 2026
order: 3
team: true
repo: https://github.com/asishreddymallu/KLA-Image-Restoration
sticker: { label: U-Net, accent: ball }
---

The model takes a noisy 128×128 low-resolution inspection image and returns a restored
256×256 image. It has about 1.57 million trainable parameters.

Training paired the KLA data with synthetic degradation from a statistically validated,
signal-dependent noise model with two regimes. On the 320 real validation images the
augmented model reached 28.66 dB PSNR and 0.947 SSIM, ahead of the model trained on real
data alone; the same held on a separate holdout set.
