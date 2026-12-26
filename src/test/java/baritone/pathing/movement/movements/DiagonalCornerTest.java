package baritone.pathing.movement.movements;

import adris.altoclef.util.helpers.ItemFixture;
import baritone.api.utils.BetterBlockPos;
import baritone.pathing.sim.BoxList;
import baritone.pathing.sim.CollisionProvider;
import baritone.pathing.sim.PlayerSim;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.CocoaBlock;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.material.FluidState;
import net.minecraft.world.phys.AABB;
import org.junit.BeforeClass;
import org.junit.Test;

import static org.junit.Assert.*;

public class DiagonalCornerTest {
    private static final BetterBlockPos SRC = new BetterBlockPos(0, 64, 0);
    private static final BetterBlockPos DEST = new BetterBlockPos(1, 64, 1);

    @BeforeClass
    public static void boot() {
        ItemFixture.boot();
    }

    // Both steering and the simulator see the game's actual cocoa collision shape.
    private record Corner(BetterBlockPos pod, Direction facing) implements BlockGetter, CollisionProvider {
        @Override
        public BlockState getBlockState(BlockPos pos) {
            if (pos.equals(pod)) {
                return Blocks.COCOA.defaultBlockState().setValue(CocoaBlock.AGE, 1).setValue(CocoaBlock.FACING, facing);
            }
            if (pos.equals(pod.relative(facing))) return Blocks.JUNGLE_LOG.defaultBlockState();
            if (pos.getY() == 63 || pos.equals(DEST.south())) return Blocks.GRASS_BLOCK.defaultBlockState();
            return Blocks.AIR.defaultBlockState();
        }

        @Override
        public void boxes(int x, int y, int z, BoxList out) {
            BlockPos pos = new BlockPos(x, y, z);
            getBlockState(pos).getCollisionShape(this, pos).forAllBoxes((a, b, c, d, e, f) ->
                    out.add(x + a, y + b, z + c, x + d, y + e, z + f));
        }

        @Override public boolean plain(int x, int y, int z) { return true; }
        @Override public BlockEntity getBlockEntity(BlockPos pos) { return null; }
        @Override public FluidState getFluidState(BlockPos pos) { return getBlockState(pos).getFluidState(); }
        @Override public int getHeight() { return 384; }
        @Override public int getMinY() { return -64; }
    }

    private static AABB body(double x, double z) {
        double r = PlayerSim.Params.vanilla().width() / 2;
        return new AABB(x - r, 64, z - r, x + r, 65.8, z + r);
    }

    @Test
    public void clearsThePodBeforeTheGrassStep() {
        for (int height = 0; height <= 1; height++) {
            Corner world = new Corner(SRC.east().above(height), Direction.EAST);
            assertFalse("aiming straight into the pod stays pinned", reachesStep(world, false));
            assertTrue("recover past the pod at height " + height, reachesStep(world, true));
        }
    }

    private static boolean reachesStep(Corner world, boolean recover) {
        PlayerSim player = new PlayerSim(PlayerSim.Params.vanilla(), world);
        player.x = .98;
        player.y = 64;
        player.z = .01;
        player.vx = .33;
        player.vy = -.0784;
        player.vz = -.06;
        player.onGround = true;
        for (int tick = 0; tick < 40; tick++) {
            BetterBlockPos feet = new BetterBlockPos(player.x, player.y, player.z);
            if (feet.equals(DEST)) return true;
            boolean backOut = recover && player.horizontalCollision && player.onGround
                    && MovementDiagonal.caughtInCorner(world, SRC, DEST, feet, body(player.x, player.z));
            BetterBlockPos aim = backOut ? SRC : DEST;
            float yaw = (float) Math.toDegrees(Math.atan2(player.x - aim.x - .5, aim.z + .5 - player.z));
            assertTrue(player.tick(new PlayerSim.Controls(1, 0, false, false, yaw)));
        }
        return false;
    }

    @Test
    public void slidingAlongThePodDoesNotTurnBack() {
        Corner world = new Corner(SRC.east(), Direction.EAST);
        // Flush against the west face. South is open even though east is blocked.
        assertFalse(MovementDiagonal.caughtInCorner(world, SRC, DEST, SRC.east(), body(1.2625, .5)));
    }

    @Test
    public void checksTheOtherCornerAndTheDirectionOfTravel() {
        Corner world = new Corner(SRC.south(), Direction.SOUTH);
        AABB pressed = body(.0125, 1.5);
        assertTrue(MovementDiagonal.caughtInCorner(world, SRC, DEST, SRC.south(), pressed));
        assertFalse(MovementDiagonal.caughtInCorner(world, SRC, SRC.west().south(), SRC.south(), pressed));
        assertFalse(MovementDiagonal.caughtInCorner(world, SRC, DEST.above(), SRC.south(), pressed));
    }
}
