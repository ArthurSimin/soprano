package adris.altoclef.tasks.squashed;

import adris.altoclef.util.ItemTarget;
import adris.altoclef.util.helpers.ItemFixture;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import org.junit.BeforeClass;
import org.junit.Test;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class ShieldOrderTest {
    @BeforeClass
    public static void boot() {
        ItemFixture.boot();
    }

    private final ItemTarget shields = new ItemTarget(Items.SHIELD, 4);
    private final ItemStack output = new ItemStack(Items.SHIELD);

    @Test
    public void keepTheWholeBatchInTheGridUntilItFits() {
        GatherBillTask order = GatherBillTask.forGet(shields);
        assertTrue(order.needsShieldRoom(output, 4, 4, 2));
        assertTrue(order.needsShieldRoom(output, 4, 4, 3));
        assertFalse(order.needsShieldRoom(output, 4, 4, 4));
        assertTrue(order.needsShieldRoom(output, 1, 1, 0));
    }

    @Test
    public void onlyReserveForTheReadyShieldsStillOwed() {
        GatherBillTask order = GatherBillTask.forGet(shields);
        assertFalse(order.needsShieldRoom(output, 4, 2, 2));
        assertFalse(order.needsShieldRoom(output, 3, 4, 3));
        assertFalse(order.needsShieldRoom(new ItemStack(Items.CRAFTING_TABLE), 1, 1, 0));
    }

    @Test
    public void otherGatherersAndMixedOrdersKeepTheirOwnPolicy() {
        ItemTarget iron = new ItemTarget(Items.IRON_INGOT);
        assertFalse(new GatherBillTask(shields).needsShieldRoom(output, 4, 4, 0));
        assertFalse(GatherBillTask.forGet(shields, iron).needsShieldRoom(output, 4, 4, 0));
        assertFalse(GatherBillTask.forGet(iron).needsShieldRoom(output, 4, 4, 0));
    }
}
