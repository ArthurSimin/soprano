package adris.altoclef.tasks.resources;

import adris.altoclef.tasks.construction.CastLava;
import net.minecraft.core.BlockPos;
import org.junit.Test;

import static adris.altoclef.tasks.construction.CastLava.Mat.*;
import static org.junit.Assert.*;

public class CollectObsidianTaskTest {
    private static final BlockPos SHORE = new BlockPos(1157, 64, 330);
    private static final CastLava.Cells FLAT = p -> p.getY() < 64 ? SOLID : OPEN;

    @Test
    public void neverHaulLavaBackToTheStartOfTheSearch() {
        BlockPos start = new BlockPos(928, 64, 204);
        assertEquals(SHORE, CollectObsidianTask.moldNear(SHORE, start, p -> true));
        BlockPos mold = SHORE.east(8);
        assertEquals(mold, CollectObsidianTask.moldNear(SHORE, mold, p -> true));
        assertEquals(SHORE, CollectObsidianTask.moldNear(SHORE, mold, p -> !p.equals(mold)));
        assertNull(CollectObsidianTask.moldNear(SHORE, mold, p -> false));
    }

    @Test
    public void skipPoolEdgesAndBlockedPouringStands() {
        assertTrue(CollectObsidianTask.dryMold(FLAT, SHORE));
        assertFalse(CollectObsidianTask.dryMold(p -> p.equals(SHORE.below()) ? LAVA : FLAT.at(p), SHORE));
        assertFalse(CollectObsidianTask.dryMold(p -> p.equals(SHORE.east()) ? WATER : FLAT.at(p), SHORE));
        assertFalse(CollectObsidianTask.dryMold(p -> p.equals(SHORE.west().above()) ? SOLID : FLAT.at(p), SHORE));
        assertFalse(CollectObsidianTask.dryMold(p -> p.equals(SHORE.above(2)) ? LAVA : FLAT.at(p), SHORE));
    }
}
