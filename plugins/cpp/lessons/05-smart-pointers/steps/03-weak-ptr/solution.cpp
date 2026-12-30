#include <memory>
#include <string>
#include <utility>
#include <vector>

struct Folder {
  explicit Folder(std::string name) : name(std::move(name)) {}

  std::string name;
  std::weak_ptr<Folder> parent;
  std::vector<std::shared_ptr<Folder>> children;
};

// Creates a folder inside parent and returns it.
std::shared_ptr<Folder> add_child(const std::shared_ptr<Folder>& parent, std::string name) {
  auto child = std::make_shared<Folder>(std::move(name));
  child->parent = parent;
  parent->children.push_back(child);
  return child;
}

// "root/docs/cv": the names from the root down to this folder.
std::string path_of(const Folder& folder) {
  if (auto parent = folder.parent.lock()) return path_of(*parent) + "/" + folder.name;
  return folder.name;
}
