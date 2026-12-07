using UnityEngine;
namespace Game.Inventory {
  public class ItemDto { public string Sku; }
  public class InventoryService : MonoBehaviour {
    [SerializeField] private int capacity = 24;
    public ItemDto CreateItem(string sku) => new ItemDto { Sku = sku };
  }
}