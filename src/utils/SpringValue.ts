export const MAX_TILT = 25 * (Math.PI / 180) // 25 degrees in radians
export const STIFFNESS = 0.15
export const DAMPING = 0.7

export class SpringValue {
  position: number
  velocity = 0
  target: number

  constructor(initial: number) {
    this.position = initial
    this.target = initial
  }

  update(dt: number): void {
    // Integrate in steps of at most one 60 Hz frame. A single larger step
    // overshoots, and below ~21 fps the spring diverged and spun the card round.
    let frames = Math.min(dt, 0.1) * 60
    while (frames > 0) {
      const h = Math.min(frames, 1)
      const accel = -STIFFNESS * (this.position - this.target) - DAMPING * this.velocity
      this.velocity += accel * h
      this.position += this.velocity * h
      frames -= h
    }
  }
}
