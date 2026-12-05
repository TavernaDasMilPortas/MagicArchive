using UnityEngine;

namespace MagicArchive.Fixtures
{
    public class GoodComponent : MonoBehaviour
    {
        [SerializeField] private ScriptableObject itemDatabase;
        [SerializeField] private string debugLabel;
        private object currentOwner;
    }
}
