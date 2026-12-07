using Game.Combat;
using Game.Inventory;
namespace Game.Core {
  public class GameManager {
    private CombatController combat;
    private InventoryService inventory;
    public void Tick() { combat?.ApplyHit(1); inventory?.CreateItem("potion"); }
    public void SaveState() {}
    public void PlayAudioCue() {}
    public void SyncSettings() {}
  }
}