/* Set up inferred memory regions and known command-table entries for Ghidra. */
import java.math.BigInteger;
import java.nio.file.Files;
import java.nio.file.Path;
import ghidra.app.script.GhidraScript;
import ghidra.program.model.address.Address;
import ghidra.program.model.lang.Register;
import ghidra.program.model.mem.MemoryBlock;
import ghidra.program.model.symbol.SourceType;

public class SeedFactory extends GhidraScript {
    @Override
    public void run() throws Exception {
        byte[] ilm = new byte[0x1038];
        currentProgram.getMemory().getBytes(toAddr(0x8002104aL), ilm);
        MemoryBlock copied = createMemoryBlock("ilm_startup_copy", toAddr(0), ilm, false);
        copied.setExecute(true);
        MemoryBlock ram = currentProgram.getMemory().createUninitializedBlock("sram", toAddr(0x80000), 0x20000, false);
        ram.setWrite(true);
        Register gp = currentProgram.getRegister("gp");
        if (gp != null) {
            currentProgram.getProgramContext().setValue(gp, toAddr(0), toAddr(0x1037), BigInteger.valueOf(0x80b00));
            Address start = toAddr(0x80021000L);
            currentProgram.getProgramContext().setValue(gp, start, currentProgram.getMemory().getBlock(start).getEnd(), BigInteger.valueOf(0x80b00));
        }
        for (String line : Files.readAllLines(Path.of(getScriptArgs()[0]))) {
            String[] parts = line.split(" ");
            Address entry = toAddr(Long.parseUnsignedLong(parts[0], 16));
            createLabel(entry, parts[1], true, SourceType.ANALYSIS);
            disassemble(entry);
            if (getFunctionAt(entry) == null) createFunction(entry, parts[1]);
        }
    }
}
