package app.aero.stride;

/**
 * Segment filter for foreground GNSS observations. Units are SI. Each fix is a new
 * observation, never a repeated last position. Calibrated steps cover short gaps only.
 */
public final class Movement {
    public record Fix(double lat, double lon, double accuracyM) {
        public boolean valid() {
            return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && accuracyM > 0 && accuracyM <= 20;
        }
    }
    public record Segment(long mm, String source, Fix point) {}
    private Fix last;
    private long gapMs;
    private final double stepMetres;
    private final boolean indoor;
    public Movement(boolean indoor, double calibratedStepMetres) {
        if (!(calibratedStepMetres >= 0 && calibratedStepMetres <= 2.5))
            throw new IllegalArgumentException("step length");
        this.stepMetres = calibratedStepMetres;
        this.indoor = indoor;
    }
    public void reset() { last = null; gapMs = 0; }
    public static double metres(Fix a, Fix b) {
        double lat = Math.sin(Math.toRadians(b.lat - a.lat)/2);
        double lon = Math.sin(Math.toRadians(b.lon - a.lon)/2);
        double h = lat*lat + Math.cos(Math.toRadians(a.lat))*Math.cos(Math.toRadians(b.lat))*lon*lon;
        return 12742000 * Math.asin(Math.sqrt(Math.min(1,h)));
    }
    public Segment sample(long dt, Fix fix, int steps) {
        if (dt <= 0 || steps < 0) throw new IllegalArgumentException("sample");
        if (dt > 5000) reset();
        if (!indoor && fix != null && fix.valid()) {
            Fix prior = last;
            last = fix;
            if (prior != null) {
                double m = metres(prior,fix);
                if (m <= 11 * dt/1000.0) {
                    gapMs = 0;
                    return new Segment(Math.round(m * 1000),"gps",fix);
                }
                last = null; // an outlier cannot become the next reference
            } else if (gapMs == 0) {
                return new Segment(0,"anchor",fix);
            }
        } else last = null;
        gapMs += dt;
        boolean canEstimate = dt <= 5000 && (indoor || gapMs <= 10000) &&
            stepMetres > 0 && steps > 0 && steps <= 1 + dt / 200 && steps*stepMetres <= dt*0.011;
        return new Segment(canEstimate ? Math.round(steps*stepMetres*1000) : 0,
                           canEstimate ? "imu" : "unknown", last);
    }
}
