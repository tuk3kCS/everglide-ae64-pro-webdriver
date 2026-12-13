/* Export address-indexed decompiler output and record failures explicitly. */
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import ghidra.app.decompiler.DecompInterface;
import ghidra.app.decompiler.DecompileResults;
import ghidra.app.script.GhidraScript;
import ghidra.program.model.listing.Function;

public class ExportFactoryC extends GhidraScript {
    @Override
    public void run() throws Exception {
        var args = getScriptArgs();
        DecompInterface decompiler = new DecompInterface();
        decompiler.toggleCCode(true);
        decompiler.toggleSyntaxTree(false);
        decompiler.openProgram(currentProgram);
        int complete = 0, incomplete = 0;
        try (var writer = new PrintWriter(Files.newBufferedWriter(Path.of(args[0]), StandardCharsets.UTF_8))) {
            writer.printf("/* AE64 Pro factory v%s, decompiled with Ghidra 12.0.4.\n", args[1]);
            writer.println(" * Analysis pseudocode. Symbol names, types, and boundaries may be inferred. */");
            for (Function function : currentProgram.getFunctionManager().getFunctions(true)) {
                if (monitor.isCancelled()) break;
                writer.printf("\n/* %s %s */\n", function.getEntryPoint(), function.getName());
                DecompileResults result = decompiler.decompileFunction(function, 10, monitor);
                if (result.decompileCompleted() && result.getDecompiledFunction() != null) {
                    writer.println(result.getDecompiledFunction().getC());
                    complete++;
                } else {
                    writer.printf("/* Unavailable: %s */\n", result.getErrorMessage().replace("*/", "* /"));
                    incomplete++;
                }
            }
            writer.printf("\n/* Exported %d functions. Unavailable %d. */\n", complete, incomplete);
        } finally {
            decompiler.dispose();
        }
        println("Factory v" + args[1] + ": " + complete + " decompiled, " + incomplete + " unavailable");
    }
}
