"""Write a mono Paula DMA span at one stated PAL period."""
import wave


def write_preview(destination, pcm, period):
    rate = round(3546895 / period)
    with wave.open(str(destination), "wb") as stream:
        stream.setparams((1, 1, rate, 0, "NONE", "not compressed"))
        stream.writeframes(bytes(b ^ 128 for b in pcm))
    return dict(file=destination.name, period=period, clock="PAL", rate_hz=rate)
