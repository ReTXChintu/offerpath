#include "main.cpp"
#include "lab.h"

CHECK("path_of follows the parents up to the root") {
  auto root = std::make_shared<Folder>("root");
  auto docs = add_child(root, "docs");
  auto cv = add_child(docs, "cv");
  EXPECT_EQ(path_of(*root), std::string("root"));
  EXPECT_EQ(path_of(*docs), std::string("root/docs"));
  EXPECT_EQ(path_of(*cv), std::string("root/docs/cv"));
  EXPECT_EQ(root->children.size(), std::size_t{1});
}

CHECK("A child does not own its parent") {
  auto root = std::make_shared<Folder>("root");
  auto a = add_child(root, "a");
  auto b = add_child(root, "b");
  EXPECT_EQ(root.use_count(), 1L, "root.use_count() after adding two children: the children's parent pointers must not count as owners");
}

CHECK("Dropping the root frees the whole tree") {
  {
    auto root = std::make_shared<Folder>("root");
    auto docs = add_child(root, "docs");
    add_child(docs, "cv");
    add_child(docs, "letters");
    add_child(root, "photos");
  }
  EXPECT_ALL_FREED("After the last pointer to the root is gone, every folder must be freed. A shared_ptr back to the parent makes a cycle that never reaches a count of zero.");
}

CHECK("A folder whose parent is gone is treated as a root") {
  std::shared_ptr<Folder> orphan;
  {
    auto root = std::make_shared<Folder>("root");
    orphan = add_child(root, "kept");
  }
  EXPECT_EQ(path_of(*orphan), std::string("kept"), "path_of a folder whose parent was destroyed");
}
