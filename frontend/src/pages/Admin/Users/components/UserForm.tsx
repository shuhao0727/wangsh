/**
 * 用户表单组件
 */

import React, { useEffect } from "react";
import { roleOptions, statusOptions, studyYearOptions } from "../data";
import type { UserFormProps } from "../types";
import { Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const formSchema = z.object({
  student_id: z.string().trim().min(1, "请输入学号").regex(/^\S+$/, "学号不能包含空格"),
  username: z.string().optional().refine((v) => !v || /^\S+$/.test(v), "用户名不能包含空格"),
  full_name: z.string().trim().min(1, "请输入姓名"),
  role_code: z.string().trim().min(1, "请选择角色"),
  study_year: z.string().trim().regex(/^\d{4}$/, "请输入4位数字的学年，例如：2025"),
  class_name: z.string().trim().min(1, "请输入班级"),
  is_active: z.boolean(),
});

type FormValues = z.infer<typeof formSchema>;

const DEFAULT_VALUES: FormValues = {
  student_id: "",
  username: "",
  full_name: "",
  role_code: "student",
  study_year: "",
  class_name: "",
  is_active: true,
};

const UserForm: React.FC<UserFormProps> = ({
  visible,
  editingUser,
  onSubmit,
  onCancel,
}) => {
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: DEFAULT_VALUES,
  });

  useEffect(() => {
    if (!visible) return;
    if (editingUser) {
      form.reset({
        student_id: editingUser.student_id || "",
        username: editingUser.username || "",
        full_name: editingUser.full_name || "",
        role_code: editingUser.role_code || "student",
        study_year: editingUser.study_year || "",
        class_name: editingUser.class_name || "",
        is_active: editingUser.is_active ?? true,
      });
      return;
    }
    form.reset(DEFAULT_VALUES);
  }, [visible, editingUser, form]);

  const handleFormSubmit = (values: FormValues) => {
    onSubmit({
      ...values,
      username: values.username?.trim() || undefined,
    });
  };

  return (
    <Dialog open={visible} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{editingUser ? "编辑用户" : "添加用户"}</DialogTitle>
          <DialogDescription>
            {editingUser
              ? "修改用户基础信息、班级归属与启用状态。"
              : "填写账号身份与班级归属以创建新用户。"}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleFormSubmit)}
            className="space-y-5"
          >
            <div className="space-y-3.5">
              <div className="text-xs font-semibold tracking-wide text-[var(--ws-color-text-tertiary)]">
                账号身份
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="student_id"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium text-text-secondary">
                        学号
                        <span className="ml-0.5 text-error" aria-hidden="true">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder="请输入学号"
                          className="font-mono"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="full_name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium text-text-secondary">
                        姓名
                        <span className="ml-0.5 text-error" aria-hidden="true">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input placeholder="请输入姓名" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="username"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium text-text-secondary">
                        用户名
                        <span className="ml-1.5 font-normal text-[var(--ws-color-text-tertiary)]">
                          选填
                        </span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder="请输入用户名（可选）"
                          className="font-mono"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="role_code"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium text-text-secondary">
                        角色
                        <span className="ml-0.5 text-error" aria-hidden="true">*</span>
                      </FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="请选择角色" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {(editingUser ? roleOptions.filter(r => r.value !== "super_admin") : roleOptions).map((role) => (
                            <SelectItem key={role.value} value={role.value}>
                              {role.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>

            <div className="space-y-3.5 border-t border-[var(--ws-color-border-secondary)] pt-4">
              <div className="text-xs font-semibold tracking-wide text-[var(--ws-color-text-tertiary)]">
                班级与状态
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <FormField
                  control={form.control}
                  name="study_year"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium text-text-secondary">
                        学年
                        <span className="ml-0.5 text-error" aria-hidden="true">*</span>
                      </FormLabel>
                      <Select
                        value={field.value || undefined}
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="请选择学年" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {studyYearOptions.map((year) => (
                            <SelectItem key={year.value} value={year.value}>
                              {year.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="class_name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium text-text-secondary">
                        班级
                        <span className="ml-0.5 text-error" aria-hidden="true">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input placeholder="如：高一(1)班" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="is_active"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium text-text-secondary">
                        状态
                        <span className="ml-0.5 text-error" aria-hidden="true">*</span>
                      </FormLabel>
                      <Select
                        value={field.value ? "true" : "false"}
                        onValueChange={(v) => field.onChange(v === "true")}
                      >
                        <FormControl>
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="请选择状态" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {statusOptions.map((status) => (
                            <SelectItem
                              key={String(status.value)}
                              value={String(status.value)}
                            >
                              {status.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>

            <DialogFooter className="gap-2 border-t border-[var(--ws-color-border-secondary)] pt-4 sm:space-x-0">
              <Button
                type="button"
                variant="outline"
                onClick={onCancel}
                disabled={form.formState.isSubmitting}
              >
                取消
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                {editingUser ? "保存" : "添加"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default UserForm;
