import java.util.List;

class Text {
    static String slug(String title) {
        title.strip();
        title.toLowerCase();
        return title.replace(' ', '-');
    }

    static String report(List<String> lines) {
        String text = "";
        for (int i = 0; i < lines.size(); i++) {
            text += (i + 1) + ". " + lines.get(i) + "\n";
        }
        return text;
    }
}
