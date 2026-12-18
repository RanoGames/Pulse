package ru.pulsetrack.app;

public class LinksTest {
    private static void must(boolean condition) {
        if (!condition) throw new AssertionError();
    }
    public static void main(String[] args) {
        must(Links.trusted(Links.HOME));
        must(Links.trusted("https://pulse-track.ru:443/?hr-demo=1"));
        must(Links.web("https://example.org/"));
        must(Links.downloadable("blob:https://pulse-track.ru/example"));
        must(Links.downloadable("https://pulse-track.ru/api/v1/guide.pdf"));
        for (String url : new String[]{null, "", "http://pulse-track.ru/",
                "https://pulse-track.ru.example.org/", "https://pulse-track.ru:8080/",
                "https://user@pulse-track.ru/", "file:///test", "content://test",
                "blob:https://example.org/id", "about:blank"}) {
            must(!Links.trusted(url));
            must(!Links.downloadable(url));
        }
        must(Links.filename("Карта.pdf").equals("Карта.pdf"));
        must(!Links.filename("../file.txt").contains("/"));
        System.out.println("Android links OK");
    }
}
