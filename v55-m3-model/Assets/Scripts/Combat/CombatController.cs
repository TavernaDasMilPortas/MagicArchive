using System;
using UnityEngine;
using UnityEngine.Events;
using Game.Inventory;
namespace Game.Combat {
  public class ItemDto { public int Damage; }
  public class CombatController : MonoBehaviour {
    [SerializeField] private float baseDamage = 10f;
    [SerializeField] private int comboLimit = 3;
    public event Action<int> OnHit;
    public UnityEvent OnDeath;
    private float hp = 100f;
    private float timer = 0f;
    public void ApplyHit(int dmg) {
      hp += -dmg;
      timer += Time.deltaTime;
      OnHit?.Invoke(dmg);
    }
    public void Start() {
      OnHit += HandleHit;
      OnDeath?.AddListener(HandleDeath);
    }
    private void HandleHit(int v) {}
    private void HandleDeath() {}
  }
}