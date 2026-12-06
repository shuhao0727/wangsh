import React from "react";
import GroupDiscussionWorkspace from "./GroupDiscussionWorkspace";
import { AdminPage } from "@components/Admin";

const AdminGroupDiscussionPage: React.FC = () => {
  return (
    <AdminPage scrollable={false}>
      <GroupDiscussionWorkspace />
    </AdminPage>
  );
};

export default AdminGroupDiscussionPage;
