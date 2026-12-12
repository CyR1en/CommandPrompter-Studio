import dev.cyr1en.promptpaper.preset.PresetRegistry;
import java.io.File;

// Optional compatibility test, using the plugin's file-based registry constructor.
public class VerifyExport {
  public static void main(String[] args) {
    for (String path : args) {
      var file = new File(path);
      if (!file.isFile()) throw new IllegalArgumentException("No file at " + path);
      var registry = new PresetRegistry(file, () -> null);
      registry.reload();
      System.out.printf("%s accepted: %d prompts, %d post-commands, %d gates, %d conditions%n",
          file.getName(), registry.promptCount(), registry.postCommandCount(),
          registry.approvalGateCount(), registry.conditionalPostCommandCount());
    }
  }
}
