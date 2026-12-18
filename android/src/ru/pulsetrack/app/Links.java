package ru.pulsetrack.app;

import java.net.URI;

final class Links {
    static final String HOME = "https://pulse-track.ru/?mobile=android";
    private Links() {}

    static boolean web(String link) {
        if (link == null) return false;
        try {
            URI u = URI.create(link);
            return ("https".equalsIgnoreCase(u.getScheme()) || "http".equalsIgnoreCase(u.getScheme()))
                    && u.getHost() != null && u.getRawUserInfo() == null;
        } catch (IllegalArgumentException ex) { return false; }
    }

    static boolean trusted(String link) {
        if (!web(link)) return false;
        URI u = URI.create(link);
        return "https".equalsIgnoreCase(u.getScheme()) &&
                ("pulse-track.ru".equalsIgnoreCase(u.getRawAuthority())
                        || "pulse-track.ru:443".equalsIgnoreCase(u.getRawAuthority()));
    }

    static boolean downloadable(String link) {
        return trusted(link) || (link != null && link.startsWith("blob:https://pulse-track.ru/"));
    }

    static String filename(String name) {
        String safe = name.replaceAll("[^\\p{L}\\p{N}_. -]", "_").replaceFirst("^\\.+", "").trim();
        if (safe.length() > 100) safe = safe.substring(safe.length() - 100);
        return safe.isEmpty() ? "Pulse" : safe;
    }
}
