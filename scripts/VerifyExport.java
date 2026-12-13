import dev.cyr1en.promptcore.config.RecordConfigLoader;
import dev.cyr1en.promptpaper.config.CommandPrompterConfig;
import dev.cyr1en.promptpaper.config.PromptConfig;
import dev.cyr1en.promptpaper.preset.PresetRegistry;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.ArrayList;

// Optional compatibility test against an already compiled plugin checkout.
public class VerifyExport {
  public static void main(String[] args) throws IOException {
    for (String path : args) {
      var file = new File(path);
      if (!file.isFile()) throw new IllegalArgumentException("No file at " + path);
      switch (file.getName()) {
        case "config.yml" -> verifyYaml(file, CommandPrompterConfig.class);
        case "prompt-config.yml" -> verifyYaml(file, PromptConfig.class);
        default -> {
          var registry = new PresetRegistry(file, () -> null);
          registry.reload();
          System.out.printf("%s accepted: %d prompts, %d post-commands, %d gates, %d conditions%n",
              file.getName(), registry.promptCount(), registry.postCommandCount(),
              registry.approvalGateCount(), registry.conditionalPostCommandCount());
        }
      }
    }
  }

  private static void verifyYaml(File file, Class<?> type) throws IOException {
    // The plugin writes missing defaults on load. Never change the file under test.
    var dir = Files.createTempDirectory("studio-config-");
    var copy = dir.resolve(file.getName());
    try {
      Files.copy(file.toPath(), copy);
      var warnings = new ArrayList<String>();
      var record = new RecordConfigLoader(dir.toFile(), warnings::add).getConfig(type);
      if (record instanceof PromptConfig prompt) warnings.addAll(prompt.itemModelWarnings());
      if (!warnings.isEmpty()) throw new IllegalArgumentException(String.join("\n", warnings));
      System.out.println(file + " accepted");
    } finally {
      Files.deleteIfExists(copy);
      Files.deleteIfExists(dir);
    }
  }
}
