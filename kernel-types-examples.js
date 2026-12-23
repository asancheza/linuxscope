// Recorded native pahole type metadata, NOT live objects or the viewer's kernel.
window.LinuxScopeKernelTypeExamples = {
  "task_struct": {
    "schema_version": 1,
    "type_name": "task_struct",
    "captured_unix_ms": "1798034597687",
    "collector_kernel_release": "6.12.76-linuxkit",
    "collector_architecture": "aarch64",
    "tool_version": "v1.24",
    "source": {
      "path": "/sys/kernel/btf/vmlinux",
      "format": "btf",
      "file_bytes": "6334868",
      "device": "74",
      "inode": "643",
      "relationship_to_running_kernel": "Standard running-kernel BTF sysfs source in the collector's mount namespace; not an independent build-ID verification."
    },
    "size_bytes": "4160",
    "members": [
      {
        "declaration": "struct thread_info         thread_info;",
        "offset": "0",
        "size_bytes": "24",
        "referenced_type": "thread_info"
      },
      {
        "declaration": "unsigned int               __state;",
        "offset": "24",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               saved_state;",
        "offset": "28",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "void *                     stack;",
        "offset": "32",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "refcount_t                 usage;",
        "offset": "40",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               flags;",
        "offset": "44",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               ptrace;",
        "offset": "48",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        on_cpu;",
        "offset": "52",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct __call_single_node  wake_entry;",
        "offset": "56",
        "size_bytes": "16",
        "referenced_type": "__call_single_node"
      },
      {
        "declaration": "unsigned int               wakee_flips;",
        "offset": "72",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          wakee_flip_decay_ts;",
        "offset": "80",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct task_struct *       last_wakee;",
        "offset": "88",
        "size_bytes": "8",
        "referenced_type": "task_struct"
      },
      {
        "declaration": "int                        recent_used_cpu;",
        "offset": "96",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        wake_cpu;",
        "offset": "100",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        on_rq;",
        "offset": "104",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        prio;",
        "offset": "108",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        static_prio;",
        "offset": "112",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        normal_prio;",
        "offset": "116",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               rt_priority;",
        "offset": "120",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct sched_entity        se;",
        "offset": "128",
        "size_bytes": "256",
        "referenced_type": "sched_entity"
      },
      {
        "declaration": "struct sched_rt_entity     rt;",
        "offset": "384",
        "size_bytes": "48",
        "referenced_type": "sched_rt_entity"
      },
      {
        "declaration": "struct sched_dl_entity     dl;",
        "offset": "432",
        "size_bytes": "248",
        "referenced_type": "sched_dl_entity"
      },
      {
        "declaration": "struct sched_dl_entity *   dl_server;",
        "offset": "680",
        "size_bytes": "8",
        "referenced_type": "sched_dl_entity"
      },
      {
        "declaration": "const struct sched_class  * sched_class;",
        "offset": "688",
        "size_bytes": "8",
        "referenced_type": "sched_class"
      },
      {
        "declaration": "struct task_group *        sched_task_group;",
        "offset": "696",
        "size_bytes": "8",
        "referenced_type": "task_group"
      },
      {
        "declaration": "struct sched_statistics    stats;",
        "offset": "704",
        "size_bytes": "0",
        "referenced_type": "sched_statistics"
      },
      {
        "declaration": "unsigned int               policy;",
        "offset": "704",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          max_allowed_capacity;",
        "offset": "712",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "int                        nr_cpus_allowed;",
        "offset": "720",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "const cpumask_t  *         cpus_ptr;",
        "offset": "728",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "cpumask_t *                user_cpus_ptr;",
        "offset": "736",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "cpumask_t                  cpus_mask;",
        "offset": "744",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "void *                     migration_pending;",
        "offset": "752",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "short unsigned int         migration_disabled;",
        "offset": "760",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "short unsigned int         migration_flags;",
        "offset": "762",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "int                        trc_reader_nesting;",
        "offset": "764",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        trc_ipi_to_cpu;",
        "offset": "768",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "union rcu_special          trc_reader_special;",
        "offset": "772",
        "size_bytes": "4",
        "referenced_type": "rcu_special"
      },
      {
        "declaration": "struct list_head           trc_holdout_list;",
        "offset": "776",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct list_head           trc_blkd_node;",
        "offset": "792",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "int                        trc_blkd_cpu;",
        "offset": "808",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct sched_info          sched_info;",
        "offset": "816",
        "size_bytes": "32",
        "referenced_type": "sched_info"
      },
      {
        "declaration": "struct list_head           tasks;",
        "offset": "848",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct plist_node          pushable_tasks;",
        "offset": "864",
        "size_bytes": "40",
        "referenced_type": "plist_node"
      },
      {
        "declaration": "struct rb_node             pushable_dl_tasks;",
        "offset": "904",
        "size_bytes": "24",
        "referenced_type": "rb_node"
      },
      {
        "declaration": "struct mm_struct *         mm;",
        "offset": "928",
        "size_bytes": "8",
        "referenced_type": "mm_struct"
      },
      {
        "declaration": "struct mm_struct *         active_mm;",
        "offset": "936",
        "size_bytes": "8",
        "referenced_type": "mm_struct"
      },
      {
        "declaration": "struct address_space *     faults_disabled_mapping;",
        "offset": "944",
        "size_bytes": "8",
        "referenced_type": "address_space"
      },
      {
        "declaration": "int                        exit_state;",
        "offset": "952",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        exit_code;",
        "offset": "956",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        exit_signal;",
        "offset": "960",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        pdeath_signal;",
        "offset": "964",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          jobctl;",
        "offset": "968",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               personality;",
        "offset": "976",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               sched_reset_on_fork:1;",
        "offset": "980: 0",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               sched_contributes_to_load:1;",
        "offset": "980: 1",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               sched_migrated:1;",
        "offset": "980: 2",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               sched_task_hot:1;",
        "offset": "980: 3",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               sched_remote_wakeup:1;",
        "offset": "984: 0",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               sched_rt_mutex:1;",
        "offset": "984: 1",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               in_execve:1;",
        "offset": "984: 2",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               in_iowait:1;",
        "offset": "984: 3",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               in_user_fault:1;",
        "offset": "984: 4",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               in_lru_fault:1;",
        "offset": "984: 5",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               no_cgroup_migration:1;",
        "offset": "984: 6",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               frozen:1;",
        "offset": "984: 7",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               use_memdelay:1;",
        "offset": "984: 8",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               in_memstall:1;",
        "offset": "984: 9",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               in_eventfd:1;",
        "offset": "984:10",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               in_thrashing:1;",
        "offset": "984:11",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          atomic_flags;",
        "offset": "992",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct restart_block       restart_block;",
        "offset": "1000",
        "size_bytes": "56",
        "referenced_type": "restart_block"
      },
      {
        "declaration": "pid_t                      pid;",
        "offset": "1056",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "pid_t                      tgid;",
        "offset": "1060",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          stack_canary;",
        "offset": "1064",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct task_struct *       real_parent;",
        "offset": "1072",
        "size_bytes": "8",
        "referenced_type": "task_struct"
      },
      {
        "declaration": "struct task_struct *       parent;",
        "offset": "1080",
        "size_bytes": "8",
        "referenced_type": "task_struct"
      },
      {
        "declaration": "struct list_head           children;",
        "offset": "1088",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct list_head           sibling;",
        "offset": "1104",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct task_struct *       group_leader;",
        "offset": "1120",
        "size_bytes": "8",
        "referenced_type": "task_struct"
      },
      {
        "declaration": "struct list_head           ptraced;",
        "offset": "1128",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct list_head           ptrace_entry;",
        "offset": "1144",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct pid *               thread_pid;",
        "offset": "1160",
        "size_bytes": "8",
        "referenced_type": "pid"
      },
      {
        "declaration": "struct hlist_node          pid_links[4];",
        "offset": "1168",
        "size_bytes": "64",
        "referenced_type": "hlist_node"
      },
      {
        "declaration": "struct list_head           thread_node;",
        "offset": "1232",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct completion *        vfork_done;",
        "offset": "1248",
        "size_bytes": "8",
        "referenced_type": "completion"
      },
      {
        "declaration": "int *                      set_child_tid;",
        "offset": "1256",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "int *                      clear_child_tid;",
        "offset": "1264",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "void *                     worker_private;",
        "offset": "1272",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "u64                        utime;",
        "offset": "1280",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "u64                        stime;",
        "offset": "1288",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "u64                        gtime;",
        "offset": "1296",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct prev_cputime        prev_cputime;",
        "offset": "1304",
        "size_bytes": "24",
        "referenced_type": "prev_cputime"
      },
      {
        "declaration": "long unsigned int          nvcsw;",
        "offset": "1328",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          nivcsw;",
        "offset": "1336",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "u64                        start_time;",
        "offset": "1344",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "u64                        start_boottime;",
        "offset": "1352",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          min_flt;",
        "offset": "1360",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          maj_flt;",
        "offset": "1368",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct posix_cputimers     posix_cputimers;",
        "offset": "1376",
        "size_bytes": "80",
        "referenced_type": "posix_cputimers"
      },
      {
        "declaration": "struct posix_cputimers_work posix_cputimers_work;",
        "offset": "1456",
        "size_bytes": "56",
        "referenced_type": "posix_cputimers_work"
      },
      {
        "declaration": "const struct cred  *       ptracer_cred;",
        "offset": "1512",
        "size_bytes": "8",
        "referenced_type": "cred"
      },
      {
        "declaration": "const struct cred  *       real_cred;",
        "offset": "1520",
        "size_bytes": "8",
        "referenced_type": "cred"
      },
      {
        "declaration": "const struct cred  *       cred;",
        "offset": "1528",
        "size_bytes": "8",
        "referenced_type": "cred"
      },
      {
        "declaration": "struct key *               cached_requested_key;",
        "offset": "1536",
        "size_bytes": "8",
        "referenced_type": "key"
      },
      {
        "declaration": "char                       comm[16];",
        "offset": "1544",
        "size_bytes": "16",
        "referenced_type": null
      },
      {
        "declaration": "struct nameidata *         nameidata;",
        "offset": "1560",
        "size_bytes": "8",
        "referenced_type": "nameidata"
      },
      {
        "declaration": "struct sysv_sem            sysvsem;",
        "offset": "1568",
        "size_bytes": "8",
        "referenced_type": "sysv_sem"
      },
      {
        "declaration": "struct sysv_shm            sysvshm;",
        "offset": "1576",
        "size_bytes": "16",
        "referenced_type": "sysv_shm"
      },
      {
        "declaration": "struct fs_struct *         fs;",
        "offset": "1592",
        "size_bytes": "8",
        "referenced_type": "fs_struct"
      },
      {
        "declaration": "struct files_struct *      files;",
        "offset": "1600",
        "size_bytes": "8",
        "referenced_type": "files_struct"
      },
      {
        "declaration": "struct io_uring_task *     io_uring;",
        "offset": "1608",
        "size_bytes": "8",
        "referenced_type": "io_uring_task"
      },
      {
        "declaration": "struct nsproxy *           nsproxy;",
        "offset": "1616",
        "size_bytes": "8",
        "referenced_type": "nsproxy"
      },
      {
        "declaration": "struct signal_struct *     signal;",
        "offset": "1624",
        "size_bytes": "8",
        "referenced_type": "signal_struct"
      },
      {
        "declaration": "struct sighand_struct *    sighand;",
        "offset": "1632",
        "size_bytes": "8",
        "referenced_type": "sighand_struct"
      },
      {
        "declaration": "sigset_t                   blocked;",
        "offset": "1640",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "sigset_t                   real_blocked;",
        "offset": "1648",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "sigset_t                   saved_sigmask;",
        "offset": "1656",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct sigpending          pending;",
        "offset": "1664",
        "size_bytes": "24",
        "referenced_type": "sigpending"
      },
      {
        "declaration": "long unsigned int          sas_ss_sp;",
        "offset": "1688",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "size_t                     sas_ss_size;",
        "offset": "1696",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               sas_ss_flags;",
        "offset": "1704",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct callback_head *     task_works;",
        "offset": "1712",
        "size_bytes": "8",
        "referenced_type": "callback_head"
      },
      {
        "declaration": "struct audit_context *     audit_context;",
        "offset": "1720",
        "size_bytes": "8",
        "referenced_type": "audit_context"
      },
      {
        "declaration": "kuid_t                     loginuid;",
        "offset": "1728",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               sessionid;",
        "offset": "1732",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct seccomp             seccomp;",
        "offset": "1736",
        "size_bytes": "16",
        "referenced_type": "seccomp"
      },
      {
        "declaration": "struct syscall_user_dispatch syscall_dispatch;",
        "offset": "1752",
        "size_bytes": "0",
        "referenced_type": "syscall_user_dispatch"
      },
      {
        "declaration": "u64                        parent_exec_id;",
        "offset": "1752",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "u64                        self_exec_id;",
        "offset": "1760",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "spinlock_t                 alloc_lock;",
        "offset": "1768",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "raw_spinlock_t             pi_lock;",
        "offset": "1772",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct wake_q_node         wake_q;",
        "offset": "1776",
        "size_bytes": "8",
        "referenced_type": "wake_q_node"
      },
      {
        "declaration": "struct rb_root_cached      pi_waiters;",
        "offset": "1784",
        "size_bytes": "16",
        "referenced_type": "rb_root_cached"
      },
      {
        "declaration": "struct task_struct *       pi_top_task;",
        "offset": "1800",
        "size_bytes": "8",
        "referenced_type": "task_struct"
      },
      {
        "declaration": "struct rt_mutex_waiter *   pi_blocked_on;",
        "offset": "1808",
        "size_bytes": "8",
        "referenced_type": "rt_mutex_waiter"
      },
      {
        "declaration": "void *                     journal_info;",
        "offset": "1816",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct bio_list *          bio_list;",
        "offset": "1824",
        "size_bytes": "8",
        "referenced_type": "bio_list"
      },
      {
        "declaration": "struct blk_plug *          plug;",
        "offset": "1832",
        "size_bytes": "8",
        "referenced_type": "blk_plug"
      },
      {
        "declaration": "struct reclaim_state *     reclaim_state;",
        "offset": "1840",
        "size_bytes": "8",
        "referenced_type": "reclaim_state"
      },
      {
        "declaration": "struct io_context *        io_context;",
        "offset": "1848",
        "size_bytes": "8",
        "referenced_type": "io_context"
      },
      {
        "declaration": "struct capture_control *   capture_control;",
        "offset": "1856",
        "size_bytes": "8",
        "referenced_type": "capture_control"
      },
      {
        "declaration": "long unsigned int          ptrace_message;",
        "offset": "1864",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "kernel_siginfo_t *         last_siginfo;",
        "offset": "1872",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct task_io_accounting  ioac;",
        "offset": "1880",
        "size_bytes": "56",
        "referenced_type": "task_io_accounting"
      },
      {
        "declaration": "unsigned int               psi_flags;",
        "offset": "1936",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u64                        acct_rss_mem1;",
        "offset": "1944",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "u64                        acct_vm_mem1;",
        "offset": "1952",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "u64                        acct_timexpd;",
        "offset": "1960",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "nodemask_t                 mems_allowed;",
        "offset": "1968",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "seqcount_spinlock_t        mems_allowed_seq;",
        "offset": "1976",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        cpuset_mem_spread_rotor;",
        "offset": "1980",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct css_set *           cgroups;",
        "offset": "1984",
        "size_bytes": "8",
        "referenced_type": "css_set"
      },
      {
        "declaration": "struct list_head           cg_list;",
        "offset": "1992",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct robust_list_head *  robust_list;",
        "offset": "2008",
        "size_bytes": "8",
        "referenced_type": "robust_list_head"
      },
      {
        "declaration": "struct list_head           pi_state_list;",
        "offset": "2016",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct futex_pi_state *    pi_state_cache;",
        "offset": "2032",
        "size_bytes": "8",
        "referenced_type": "futex_pi_state"
      },
      {
        "declaration": "struct mutex               futex_exit_mutex;",
        "offset": "2040",
        "size_bytes": "32",
        "referenced_type": "mutex"
      },
      {
        "declaration": "unsigned int               futex_state;",
        "offset": "2072",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u8                         perf_recursion[4];",
        "offset": "2076",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct perf_event_context * perf_event_ctxp;",
        "offset": "2080",
        "size_bytes": "8",
        "referenced_type": "perf_event_context"
      },
      {
        "declaration": "struct mutex               perf_event_mutex;",
        "offset": "2088",
        "size_bytes": "32",
        "referenced_type": "mutex"
      },
      {
        "declaration": "struct list_head           perf_event_list;",
        "offset": "2120",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct rseq *              rseq;",
        "offset": "2136",
        "size_bytes": "8",
        "referenced_type": "rseq"
      },
      {
        "declaration": "u32                        rseq_len;",
        "offset": "2144",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u32                        rseq_sig;",
        "offset": "2148",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          rseq_event_mask;",
        "offset": "2152",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "int                        mm_cid;",
        "offset": "2160",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        last_mm_cid;",
        "offset": "2164",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        migrate_from_cpu;",
        "offset": "2168",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        mm_cid_active;",
        "offset": "2172",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct callback_head       cid_work;",
        "offset": "2176",
        "size_bytes": "16",
        "referenced_type": "callback_head"
      },
      {
        "declaration": "struct tlbflush_unmap_batch tlb_ubc;",
        "offset": "2192",
        "size_bytes": "2",
        "referenced_type": "tlbflush_unmap_batch"
      },
      {
        "declaration": "struct pipe_inode_info *   splice_pipe;",
        "offset": "2200",
        "size_bytes": "8",
        "referenced_type": "pipe_inode_info"
      },
      {
        "declaration": "struct page_frag           task_frag;",
        "offset": "2208",
        "size_bytes": "16",
        "referenced_type": "page_frag"
      },
      {
        "declaration": "struct task_delay_info *   delays;",
        "offset": "2224",
        "size_bytes": "8",
        "referenced_type": "task_delay_info"
      },
      {
        "declaration": "int                        nr_dirtied;",
        "offset": "2232",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        nr_dirtied_pause;",
        "offset": "2236",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          dirty_paused_when;",
        "offset": "2240",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "u64                        timer_slack_ns;",
        "offset": "2248",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "u64                        default_timer_slack_ns;",
        "offset": "2256",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          trace_recursion;",
        "offset": "2264",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct mem_cgroup *        memcg_in_oom;",
        "offset": "2272",
        "size_bytes": "8",
        "referenced_type": "mem_cgroup"
      },
      {
        "declaration": "unsigned int               memcg_nr_pages_over_high;",
        "offset": "2280",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct mem_cgroup *        active_memcg;",
        "offset": "2288",
        "size_bytes": "8",
        "referenced_type": "mem_cgroup"
      },
      {
        "declaration": "struct obj_cgroup *        objcg;",
        "offset": "2296",
        "size_bytes": "8",
        "referenced_type": "obj_cgroup"
      },
      {
        "declaration": "struct gendisk *           throttle_disk;",
        "offset": "2304",
        "size_bytes": "8",
        "referenced_type": "gendisk"
      },
      {
        "declaration": "struct uprobe_task *       utask;",
        "offset": "2312",
        "size_bytes": "8",
        "referenced_type": "uprobe_task"
      },
      {
        "declaration": "struct kmap_ctrl           kmap_ctrl;",
        "offset": "2320",
        "size_bytes": "0",
        "referenced_type": "kmap_ctrl"
      },
      {
        "declaration": "struct callback_head       rcu;",
        "offset": "2320",
        "size_bytes": "16",
        "referenced_type": "callback_head"
      },
      {
        "declaration": "refcount_t                 rcu_users;",
        "offset": "2336",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        pagefault_disabled;",
        "offset": "2340",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct task_struct *       oom_reaper_list;",
        "offset": "2344",
        "size_bytes": "8",
        "referenced_type": "task_struct"
      },
      {
        "declaration": "struct timer_list          oom_reaper_timer;",
        "offset": "2352",
        "size_bytes": "40",
        "referenced_type": "timer_list"
      },
      {
        "declaration": "refcount_t                 stack_refcount;",
        "offset": "2392",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "void *                     security;",
        "offset": "2400",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct bpf_local_storage * bpf_storage;",
        "offset": "2408",
        "size_bytes": "8",
        "referenced_type": "bpf_local_storage"
      },
      {
        "declaration": "struct bpf_run_ctx *       bpf_ctx;",
        "offset": "2416",
        "size_bytes": "8",
        "referenced_type": "bpf_run_ctx"
      },
      {
        "declaration": "struct bpf_net_context *   bpf_net_context;",
        "offset": "2424",
        "size_bytes": "8",
        "referenced_type": "bpf_net_context"
      },
      {
        "declaration": "struct llist_head          kretprobe_instances;",
        "offset": "2432",
        "size_bytes": "8",
        "referenced_type": "llist_head"
      },
      {
        "declaration": "u8                         sched_docker_op;",
        "offset": "2440",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "struct thread_struct       thread;",
        "offset": "2448",
        "size_bytes": "1680",
        "referenced_type": "thread_struct"
      }
    ],
    "command": {
      "program": "/usr/bin/pahole",
      "args": [
        "--jobs=1",
        "-F",
        "btf",
        "-C",
        "task_struct",
        "/sys/kernel/btf/vmlinux"
      ],
      "stdout": "struct task_struct {\n\tstruct thread_info         thread_info;          /*     0    24 */\n\n\t/* XXX last struct has 4 bytes of padding */\n\n\tunsigned int               __state;              /*    24     4 */\n\tunsigned int               saved_state;          /*    28     4 */\n\tvoid *                     stack;                /*    32     8 */\n\trefcount_t                 usage;                /*    40     4 */\n\tunsigned int               flags;                /*    44     4 */\n\tunsigned int               ptrace;               /*    48     4 */\n\tint                        on_cpu;               /*    52     4 */\n\tstruct __call_single_node  wake_entry;           /*    56    16 */\n\t/* --- cacheline 1 boundary (64 bytes) was 8 bytes ago --- */\n\tunsigned int               wakee_flips;          /*    72     4 */\n\n\t/* XXX 4 bytes hole, try to pack */\n\n\tlong unsigned int          wakee_flip_decay_ts;  /*    80     8 */\n\tstruct task_struct *       last_wakee;           /*    88     8 */\n\tint                        recent_used_cpu;      /*    96     4 */\n\tint                        wake_cpu;             /*   100     4 */\n\tint                        on_rq;                /*   104     4 */\n\tint                        prio;                 /*   108     4 */\n\tint                        static_prio;          /*   112     4 */\n\tint                        normal_prio;          /*   116     4 */\n\tunsigned int               rt_priority;          /*   120     4 */\n\n\t/* XXX 4 bytes hole, try to pack */\n\n\t/* --- cacheline 2 boundary (128 bytes) --- */\n\tstruct sched_entity        se;                   /*   128   256 */\n\t/* --- cacheline 6 boundary (384 bytes) --- */\n\tstruct sched_rt_entity     rt;                   /*   384    48 */\n\tstruct sched_dl_entity     dl;                   /*   432   248 */\n\t/* --- cacheline 10 boundary (640 bytes) was 40 bytes ago --- */\n\tstruct sched_dl_entity *   dl_server;            /*   680     8 */\n\tconst struct sched_class  * sched_class;         /*   688     8 */\n\tstruct task_group *        sched_task_group;     /*   696     8 */\n\t/* --- cacheline 11 boundary (704 bytes) --- */\n\tstruct sched_statistics    stats;                /*   704     0 */\n\tunsigned int               policy;               /*   704     4 */\n\n\t/* XXX 4 bytes hole, try to pack */\n\n\tlong unsigned int          max_allowed_capacity; /*   712     8 */\n\tint                        nr_cpus_allowed;      /*   720     4 */\n\n\t/* XXX 4 bytes hole, try to pack */\n\n\tconst cpumask_t  *         cpus_ptr;             /*   728     8 */\n\tcpumask_t *                user_cpus_ptr;        /*   736     8 */\n\tcpumask_t                  cpus_mask;            /*   744     8 */\n\tvoid *                     migration_pending;    /*   752     8 */\n\tshort unsigned int         migration_disabled;   /*   760     2 */\n\tshort unsigned int         migration_flags;      /*   762     2 */\n\tint                        trc_reader_nesting;   /*   764     4 */\n\t/* --- cacheline 12 boundary (768 bytes) --- */\n\tint                        trc_ipi_to_cpu;       /*   768     4 */\n\tunion rcu_special          trc_reader_special;   /*   772     4 */\n\tstruct list_head           trc_holdout_list;     /*   776    16 */\n\tstruct list_head           trc_blkd_node;        /*   792    16 */\n\tint                        trc_blkd_cpu;         /*   808     4 */\n\n\t/* XXX 4 bytes hole, try to pack */\n\n\tstruct sched_info          sched_info;           /*   816    32 */\n\t/* --- cacheline 13 boundary (832 bytes) was 16 bytes ago --- */\n\tstruct list_head           tasks;                /*   848    16 */\n\tstruct plist_node          pushable_tasks;       /*   864    40 */\n\t/* --- cacheline 14 boundary (896 bytes) was 8 bytes ago --- */\n\tstruct rb_node             pushable_dl_tasks;    /*   904    24 */\n\tstruct mm_struct *         mm;                   /*   928     8 */\n\tstruct mm_struct *         active_mm;            /*   936     8 */\n\tstruct address_space *     faults_disabled_mapping; /*   944     8 */\n\tint                        exit_state;           /*   952     4 */\n\tint                        exit_code;            /*   956     4 */\n\t/* --- cacheline 15 boundary (960 bytes) --- */\n\tint                        exit_signal;          /*   960     4 */\n\tint                        pdeath_signal;        /*   964     4 */\n\tlong unsigned int          jobctl;               /*   968     8 */\n\tunsigned int               personality;          /*   976     4 */\n\tunsigned int               sched_reset_on_fork:1; /*   980: 0  4 */\n\tunsigned int               sched_contributes_to_load:1; /*   980: 1  4 */\n\tunsigned int               sched_migrated:1;     /*   980: 2  4 */\n\tunsigned int               sched_task_hot:1;     /*   980: 3  4 */\n\n\t/* XXX 28 bits hole, try to pack */\n\n\t/* Force alignment to the next boundary: */\n\tunsigned int               :0;\n\n\tunsigned int               sched_remote_wakeup:1; /*   984: 0  4 */\n\tunsigned int               sched_rt_mutex:1;     /*   984: 1  4 */\n\tunsigned int               in_execve:1;          /*   984: 2  4 */\n\tunsigned int               in_iowait:1;          /*   984: 3  4 */\n\tunsigned int               in_user_fault:1;      /*   984: 4  4 */\n\tunsigned int               in_lru_fault:1;       /*   984: 5  4 */\n\tunsigned int               no_cgroup_migration:1; /*   984: 6  4 */\n\tunsigned int               frozen:1;             /*   984: 7  4 */\n\tunsigned int               use_memdelay:1;       /*   984: 8  4 */\n\tunsigned int               in_memstall:1;        /*   984: 9  4 */\n\tunsigned int               in_eventfd:1;         /*   984:10  4 */\n\tunsigned int               in_thrashing:1;       /*   984:11  4 */\n\n\t/* XXX 20 bits hole, try to pack */\n\t/* XXX 4 bytes hole, try to pack */\n\n\tlong unsigned int          atomic_flags;         /*   992     8 */\n\tstruct restart_block       restart_block;        /*  1000    56 */\n\t/* --- cacheline 16 boundary (1024 bytes) was 32 bytes ago --- */\n\tpid_t                      pid;                  /*  1056     4 */\n\tpid_t                      tgid;                 /*  1060     4 */\n\tlong unsigned int          stack_canary;         /*  1064     8 */\n\tstruct task_struct *       real_parent;          /*  1072     8 */\n\tstruct task_struct *       parent;               /*  1080     8 */\n\t/* --- cacheline 17 boundary (1088 bytes) --- */\n\tstruct list_head           children;             /*  1088    16 */\n\tstruct list_head           sibling;              /*  1104    16 */\n\tstruct task_struct *       group_leader;         /*  1120     8 */\n\tstruct list_head           ptraced;              /*  1128    16 */\n\tstruct list_head           ptrace_entry;         /*  1144    16 */\n\t/* --- cacheline 18 boundary (1152 bytes) was 8 bytes ago --- */\n\tstruct pid *               thread_pid;           /*  1160     8 */\n\tstruct hlist_node          pid_links[4];         /*  1168    64 */\n\t/* --- cacheline 19 boundary (1216 bytes) was 16 bytes ago --- */\n\tstruct list_head           thread_node;          /*  1232    16 */\n\tstruct completion *        vfork_done;           /*  1248     8 */\n\tint *                      set_child_tid;        /*  1256     8 */\n\tint *                      clear_child_tid;      /*  1264     8 */\n\tvoid *                     worker_private;       /*  1272     8 */\n\t/* --- cacheline 20 boundary (1280 bytes) --- */\n\tu64                        utime;                /*  1280     8 */\n\tu64                        stime;                /*  1288     8 */\n\tu64                        gtime;                /*  1296     8 */\n\tstruct prev_cputime        prev_cputime;         /*  1304    24 */\n\n\t/* XXX last struct has 4 bytes of padding */\n\n\tlong unsigned int          nvcsw;                /*  1328     8 */\n\tlong unsigned int          nivcsw;               /*  1336     8 */\n\t/* --- cacheline 21 boundary (1344 bytes) --- */\n\tu64                        start_time;           /*  1344     8 */\n\tu64                        start_boottime;       /*  1352     8 */\n\tlong unsigned int          min_flt;              /*  1360     8 */\n\tlong unsigned int          maj_flt;              /*  1368     8 */\n\tstruct posix_cputimers     posix_cputimers;      /*  1376    80 */\n\t/* --- cacheline 22 boundary (1408 bytes) was 48 bytes ago --- */\n\tstruct posix_cputimers_work posix_cputimers_work; /*  1456    56 */\n\n\t/* XXX last struct has 4 bytes of padding */\n\n\t/* --- cacheline 23 boundary (1472 bytes) was 40 bytes ago --- */\n\tconst struct cred  *       ptracer_cred;         /*  1512     8 */\n\tconst struct cred  *       real_cred;            /*  1520     8 */\n\tconst struct cred  *       cred;                 /*  1528     8 */\n\t/* --- cacheline 24 boundary (1536 bytes) --- */\n\tstruct key *               cached_requested_key; /*  1536     8 */\n\tchar                       comm[16];             /*  1544    16 */\n\tstruct nameidata *         nameidata;            /*  1560     8 */\n\tstruct sysv_sem            sysvsem;              /*  1568     8 */\n\tstruct sysv_shm            sysvshm;              /*  1576    16 */\n\tstruct fs_struct *         fs;                   /*  1592     8 */\n\t/* --- cacheline 25 boundary (1600 bytes) --- */\n\tstruct files_struct *      files;                /*  1600     8 */\n\tstruct io_uring_task *     io_uring;             /*  1608     8 */\n\tstruct nsproxy *           nsproxy;              /*  1616     8 */\n\tstruct signal_struct *     signal;               /*  1624     8 */\n\tstruct sighand_struct *    sighand;              /*  1632     8 */\n\tsigset_t                   blocked;              /*  1640     8 */\n\tsigset_t                   real_blocked;         /*  1648     8 */\n\tsigset_t                   saved_sigmask;        /*  1656     8 */\n\t/* --- cacheline 26 boundary (1664 bytes) --- */\n\tstruct sigpending          pending;              /*  1664    24 */\n\tlong unsigned int          sas_ss_sp;            /*  1688     8 */\n\tsize_t                     sas_ss_size;          /*  1696     8 */\n\tunsigned int               sas_ss_flags;         /*  1704     4 */\n\n\t/* XXX 4 bytes hole, try to pack */\n\n\tstruct callback_head *     task_works;           /*  1712     8 */\n\tstruct audit_context *     audit_context;        /*  1720     8 */\n\t/* --- cacheline 27 boundary (1728 bytes) --- */\n\tkuid_t                     loginuid;             /*  1728     4 */\n\tunsigned int               sessionid;            /*  1732     4 */\n\tstruct seccomp             seccomp;              /*  1736    16 */\n\tstruct syscall_user_dispatch syscall_dispatch;   /*  1752     0 */\n\tu64                        parent_exec_id;       /*  1752     8 */\n\tu64                        self_exec_id;         /*  1760     8 */\n\tspinlock_t                 alloc_lock;           /*  1768     4 */\n\traw_spinlock_t             pi_lock;              /*  1772     4 */\n\tstruct wake_q_node         wake_q;               /*  1776     8 */\n\tstruct rb_root_cached      pi_waiters;           /*  1784    16 */\n\t/* --- cacheline 28 boundary (1792 bytes) was 8 bytes ago --- */\n\tstruct task_struct *       pi_top_task;          /*  1800     8 */\n\tstruct rt_mutex_waiter *   pi_blocked_on;        /*  1808     8 */\n\tvoid *                     journal_info;         /*  1816     8 */\n\tstruct bio_list *          bio_list;             /*  1824     8 */\n\tstruct blk_plug *          plug;                 /*  1832     8 */\n\tstruct reclaim_state *     reclaim_state;        /*  1840     8 */\n\tstruct io_context *        io_context;           /*  1848     8 */\n\t/* --- cacheline 29 boundary (1856 bytes) --- */\n\tstruct capture_control *   capture_control;      /*  1856     8 */\n\tlong unsigned int          ptrace_message;       /*  1864     8 */\n\tkernel_siginfo_t *         last_siginfo;         /*  1872     8 */\n\tstruct task_io_accounting  ioac;                 /*  1880    56 */\n\t/* --- cacheline 30 boundary (1920 bytes) was 16 bytes ago --- */\n\tunsigned int               psi_flags;            /*  1936     4 */\n\n\t/* XXX 4 bytes hole, try to pack */\n\n\tu64                        acct_rss_mem1;        /*  1944     8 */\n\tu64                        acct_vm_mem1;         /*  1952     8 */\n\tu64                        acct_timexpd;         /*  1960     8 */\n\tnodemask_t                 mems_allowed;         /*  1968     8 */\n\tseqcount_spinlock_t        mems_allowed_seq;     /*  1976     4 */\n\tint                        cpuset_mem_spread_rotor; /*  1980     4 */\n\t/* --- cacheline 31 boundary (1984 bytes) --- */\n\tstruct css_set *           cgroups;              /*  1984     8 */\n\tstruct list_head           cg_list;              /*  1992    16 */\n\tstruct robust_list_head *  robust_list;          /*  2008     8 */\n\tstruct list_head           pi_state_list;        /*  2016    16 */\n\tstruct futex_pi_state *    pi_state_cache;       /*  2032     8 */\n\tstruct mutex               futex_exit_mutex;     /*  2040    32 */\n\t/* --- cacheline 32 boundary (2048 bytes) was 24 bytes ago --- */\n\tunsigned int               futex_state;          /*  2072     4 */\n\tu8                         perf_recursion[4];    /*  2076     4 */\n\tstruct perf_event_context * perf_event_ctxp;     /*  2080     8 */\n\tstruct mutex               perf_event_mutex;     /*  2088    32 */\n\t/* --- cacheline 33 boundary (2112 bytes) was 8 bytes ago --- */\n\tstruct list_head           perf_event_list;      /*  2120    16 */\n\tstruct rseq *              rseq;                 /*  2136     8 */\n\tu32                        rseq_len;             /*  2144     4 */\n\tu32                        rseq_sig;             /*  2148     4 */\n\tlong unsigned int          rseq_event_mask;      /*  2152     8 */\n\tint                        mm_cid;               /*  2160     4 */\n\tint                        last_mm_cid;          /*  2164     4 */\n\tint                        migrate_from_cpu;     /*  2168     4 */\n\tint                        mm_cid_active;        /*  2172     4 */\n\t/* --- cacheline 34 boundary (2176 bytes) --- */\n\tstruct callback_head       cid_work;             /*  2176    16 */\n\tstruct tlbflush_unmap_batch tlb_ubc;             /*  2192     2 */\n\n\t/* XXX 6 bytes hole, try to pack */\n\n\tstruct pipe_inode_info *   splice_pipe;          /*  2200     8 */\n\tstruct page_frag           task_frag;            /*  2208    16 */\n\tstruct task_delay_info *   delays;               /*  2224     8 */\n\tint                        nr_dirtied;           /*  2232     4 */\n\tint                        nr_dirtied_pause;     /*  2236     4 */\n\t/* --- cacheline 35 boundary (2240 bytes) --- */\n\tlong unsigned int          dirty_paused_when;    /*  2240     8 */\n\tu64                        timer_slack_ns;       /*  2248     8 */\n\tu64                        default_timer_slack_ns; /*  2256     8 */\n\tlong unsigned int          trace_recursion;      /*  2264     8 */\n\tstruct mem_cgroup *        memcg_in_oom;         /*  2272     8 */\n\tunsigned int               memcg_nr_pages_over_high; /*  2280     4 */\n\n\t/* XXX 4 bytes hole, try to pack */\n\n\tstruct mem_cgroup *        active_memcg;         /*  2288     8 */\n\tstruct obj_cgroup *        objcg;                /*  2296     8 */\n\t/* --- cacheline 36 boundary (2304 bytes) --- */\n\tstruct gendisk *           throttle_disk;        /*  2304     8 */\n\tstruct uprobe_task *       utask;                /*  2312     8 */\n\tstruct kmap_ctrl           kmap_ctrl;            /*  2320     0 */\n\tstruct callback_head       rcu;                  /*  2320    16 */\n\trefcount_t                 rcu_users;            /*  2336     4 */\n\tint                        pagefault_disabled;   /*  2340     4 */\n\tstruct task_struct *       oom_reaper_list;      /*  2344     8 */\n\tstruct timer_list          oom_reaper_timer;     /*  2352    40 */\n\n\t/* XXX last struct has 4 bytes of padding */\n\n\t/* --- cacheline 37 boundary (2368 bytes) was 24 bytes ago --- */\n\trefcount_t                 stack_refcount;       /*  2392     4 */\n\n\t/* XXX 4 bytes hole, try to pack */\n\n\tvoid *                     security;             /*  2400     8 */\n\tstruct bpf_local_storage * bpf_storage;          /*  2408     8 */\n\tstruct bpf_run_ctx *       bpf_ctx;              /*  2416     8 */\n\tstruct bpf_net_context *   bpf_net_context;      /*  2424     8 */\n\t/* --- cacheline 38 boundary (2432 bytes) --- */\n\tstruct llist_head          kretprobe_instances;  /*  2432     8 */\n\tu8                         sched_docker_op;      /*  2440     1 */\n\n\t/* XXX 7 bytes hole, try to pack */\n\n\tstruct thread_struct       thread;               /*  2448  1680 */\n\n\t/* size: 4160, cachelines: 65, members: 202 */\n\t/* sum members: 4067, holes: 12, sum holes: 53 */\n\t/* sum bitfield members: 16 bits, bit holes: 2, sum bit holes: 48 bits */\n\t/* padding: 32 */\n\t/* paddings: 4, sum paddings: 16 */\n} __attribute__((__aligned__(64)));\n",
      "stderr": "BTF: idx: 70906, Unknown kind 17\nBTF: idx: 70909, Unknown kind 17\nBTF: idx: 70937, Unknown kind 17\nBTF: idx: 70940, Unknown kind 17\nBTF: idx: 70943, Unknown kind 17\nBTF: idx: 70952, Unknown kind 17\nBTF: idx: 70964, Unknown kind 17\nBTF: idx: 71005, Unknown kind 17\nBTF: idx: 71040, Unknown kind 17\nBTF: idx: 71043, Unknown kind 17\nBTF: idx: 71046, Unknown kind 17\nBTF: idx: 71049, Unknown kind 17\nBTF: idx: 71052, Unknown kind 17\nBTF: idx: 71055, Unknown kind 17\nBTF: idx: 71058, Unknown kind 17\nBTF: idx: 71061, Unknown kind 17\nBTF: idx: 71064, Unknown kind 17\nBTF: idx: 71067, Unknown kind 17\nBTF: idx: 71069, Unknown kind 17\nBTF: idx: 71071, Unknown kind 17\nBTF: idx: 71073, Unknown kind 17\nBTF: idx: 71075, Unknown kind 17\nBTF: idx: 71077, Unknown kind 17\nBTF: idx: 71080, Unknown kind 17\nBTF: idx: 71082, Unknown kind 17\nBTF: idx: 71086, Unknown kind 17\nBTF: idx: 71088, Unknown kind 17\nBTF: idx: 71090, Unknown kind 17\nBTF: idx: 71093, Unknown kind 17\nBTF: idx: 71095, Unknown kind 17\nBTF: idx: 71098, Unknown kind 17\nBTF: idx: 71100, Unknown kind 17\nBTF: idx: 71102, Unknown kind 17\nBTF: idx: 71107, Unknown kind 17\nBTF: idx: 71110, Unknown kind 17\nBTF: idx: 71113, Unknown kind 17\nBTF: idx: 71118, Unknown kind 17\nBTF: idx: 71120, Unknown kind 17\nBTF: idx: 71150, Unknown kind 17\nBTF: idx: 71153, Unknown kind 17\nBTF: idx: 71156, Unknown kind 17\nBTF: idx: 71159, Unknown kind 17\nBTF: idx: 71162, Unknown kind 17\nBTF: idx: 71165, Unknown kind 17\nBTF: idx: 71168, Unknown kind 17\nBTF: idx: 71219, Unknown kind 17\nBTF: idx: 71224, Unknown kind 17\nBTF: idx: 71231, Unknown kind 17\nBTF: idx: 71236, Unknown kind 17\nBTF: idx: 71241, Unknown kind 17\nBTF: idx: 71243, Unknown kind 17\nBTF: idx: 71251, Unknown kind 17\nBTF: idx: 71254, Unknown kind 17\nBTF: idx: 71256, Unknown kind 17\nBTF: idx: 71290, Unknown kind 17\nBTF: idx: 71361, Unknown kind 17\nBTF: idx: 71365, Unknown kind 17\nBTF: idx: 71426, Unknown kind 17\nBTF: idx: 71479, Unknown kind 17\nBTF: idx: 71482, Unknown kind 17\nBTF: idx: 71485, Unknown kind 17\nBTF: idx: 71504, Unknown kind 17\nBTF: idx: 71507, Unknown kind 17\nBTF: idx: 71510, Unknown kind 17\nBTF: idx: 71513, Unknown kind 17\nBTF: idx: 71516, Unknown kind 17\nBTF: idx: 71519, Unknown kind 17\nBTF: idx: 71567, Unknown kind 17\nBTF: idx: 71570, Unknown kind 17\nBTF: idx: 71573, Unknown kind 17\nBTF: idx: 71586, Unknown kind 17\nBTF: idx: 71591, Unknown kind 17\nBTF: idx: 71594, Unknown kind 17\nBTF: idx: 71600, Unknown kind 17\nBTF: idx: 71603, Unknown kind 17\nBTF: idx: 71606, Unknown kind 17\nBTF: idx: 71692, Unknown kind 17\nBTF: idx: 71696, Unknown kind 17\nBTF: idx: 71701, Unknown kind 17\nBTF: idx: 71762, Unknown kind 17\nBTF: idx: 71764, Unknown kind 17\nBTF: idx: 71767, Unknown kind 17\nBTF: idx: 71769, Unknown kind 17\nBTF: idx: 71789, Unknown kind 17\nBTF: idx: 71792, Unknown kind 17\nBTF: idx: 72348, Unknown kind 17\nBTF: idx: 72391, Unknown kind 17\nBTF: idx: 72394, Unknown kind 17\nBTF: idx: 72397, Unknown kind 17\nBTF: idx: 72449, Unknown kind 17\nBTF: idx: 72464, Unknown kind 17\nBTF: idx: 72495, Unknown kind 17\nBTF: idx: 72507, Unknown kind 17\nBTF: idx: 72509, Unknown kind 17\nBTF: idx: 72531, Unknown kind 17\nBTF: idx: 72533, Unknown kind 17\nBTF: idx: 72681, Unknown kind 17\nBTF: idx: 72694, Unknown kind 17\nBTF: idx: 72697, Unknown kind 17\nBTF: idx: 72700, Unknown kind 17\nBTF: idx: 72702, Unknown kind 17\nBTF: idx: 72704, Unknown kind 17\nBTF: idx: 72707, Unknown kind 17\nBTF: idx: 72716, Unknown kind 17\nBTF: idx: 72773, Unknown kind 17\nBTF: idx: 72775, Unknown kind 17\nBTF: idx: 72790, Unknown kind 17\nBTF: idx: 72866, Unknown kind 17\nBTF: idx: 72869, Unknown kind 17\nBTF: idx: 72879, Unknown kind 17\nBTF: idx: 72907, Unknown kind 17\nBTF: idx: 72941, Unknown kind 17\nBTF: idx: 72952, Unknown kind 17\nBTF: idx: 73037, Unknown kind 17\nBTF: idx: 73040, Unknown kind 17\nBTF: idx: 73043, Unknown kind 17\nBTF: idx: 73047, Unknown kind 17\nBTF: idx: 73061, Unknown kind 17\nBTF: idx: 73117, Unknown kind 17\nBTF: idx: 73232, Unknown kind 17\nBTF: idx: 73235, Unknown kind 17\nBTF: idx: 73238, Unknown kind 17\nBTF: idx: 73252, Unknown kind 17\nBTF: idx: 73255, Unknown kind 17\nBTF: idx: 73264, Unknown kind 17\nBTF: idx: 73278, Unknown kind 17\nBTF: idx: 73281, Unknown kind 17\nBTF: idx: 73284, Unknown kind 17\nBTF: idx: 73297, Unknown kind 17\nBTF: idx: 77114, Unknown kind 17\nBTF: idx: 77121, Unknown kind 17\nBTF: idx: 81080, Unknown kind 17\nBTF: idx: 81082, Unknown kind 17\nBTF: idx: 81085, Unknown kind 17\nBTF: idx: 81087, Unknown kind 17\nBTF: idx: 81089, Unknown kind 17\nBTF: idx: 81092, Unknown kind 17\nBTF: idx: 130656, Unknown kind 17\nBTF: idx: 130917, Unknown kind 17\nBTF: idx: 130919, Unknown kind 17\nBTF: idx: 130921, Unknown kind 17\nBTF: idx: 130990, Unknown kind 17\n",
      "exit_code": 0,
      "timed_out": false,
      "output_truncated": false,
      "successful": true
    },
    "warnings": [
      "pahole emitted diagnostics: treat this report as partial and inspect stderr. Unsupported BTF kinds may require a newer pahole/libbpf; missing types or annotations are not proof of kernel absence."
    ],
    "limitations": [
      "Type metadata only: no live object values, kernel addresses, memory reads, pointer dereferencing or selected-PID task_struct lookup.",
      "Offsets vary with kernel build, configuration, compiler, architecture and layout randomization; they are not a stable ABI.",
      "Member annotations are preserved as printed by pahole. Nested types, unions and bitfields can overlap; do not sum member sizes. Unparsed lines remain in the full layout.",
      "Cacheline counts and boundaries in pahole output use the tool's rendering assumptions, not measured hardware cache topology.",
      "Source metadata is checked before/after, not an atomic content snapshot. One inspection at a time; each layout command is bounded to 5s, 1 MiB stdout and 32 KiB stderr; sources to 512 MiB."
    ]
  },
  "mm_struct": {
    "schema_version": 1,
    "type_name": "mm_struct",
    "captured_unix_ms": "1798034597728",
    "collector_kernel_release": "6.12.76-linuxkit",
    "collector_architecture": "aarch64",
    "tool_version": "v1.24",
    "source": {
      "path": "/sys/kernel/btf/vmlinux",
      "format": "btf",
      "file_bytes": "6334868",
      "device": "74",
      "inode": "643",
      "relationship_to_running_kernel": "Standard running-kernel BTF sysfs source in the collector's mount namespace; not an independent build-ID verification."
    },
    "size_bytes": "1088",
    "members": [
      {
        "declaration": "atomic_t   mm_count;",
        "offset": "0",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "} __attribute__((__aligned__(64)));",
        "offset": "0",
        "size_bytes": "64",
        "referenced_type": null
      },
      {
        "declaration": "struct maple_tree  mm_mt;",
        "offset": "64",
        "size_bytes": "16",
        "referenced_type": "maple_tree"
      },
      {
        "declaration": "long unsigned int  mmap_base;",
        "offset": "80",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  mmap_legacy_base;",
        "offset": "88",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  task_size;",
        "offset": "96",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "pgd_t *            pgd;",
        "offset": "104",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "atomic_t           membarrier_state;",
        "offset": "112",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "atomic_t           mm_users;",
        "offset": "116",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct mm_cid *    pcpu_cid;",
        "offset": "120",
        "size_bytes": "8",
        "referenced_type": "mm_cid"
      },
      {
        "declaration": "long unsigned int  mm_cid_next_scan;",
        "offset": "128",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "atomic_long_t      pgtables_bytes;",
        "offset": "136",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "int                map_count;",
        "offset": "144",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "spinlock_t         page_table_lock;",
        "offset": "148",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct rw_semaphore mmap_lock;",
        "offset": "152",
        "size_bytes": "40",
        "referenced_type": "rw_semaphore"
      },
      {
        "declaration": "struct list_head   mmlist;",
        "offset": "192",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "int                mm_lock_seq;",
        "offset": "208",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  hiwater_rss;",
        "offset": "216",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  hiwater_vm;",
        "offset": "224",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  total_vm;",
        "offset": "232",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  locked_vm;",
        "offset": "240",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "atomic64_t         pinned_vm;",
        "offset": "248",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  data_vm;",
        "offset": "256",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  exec_vm;",
        "offset": "264",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  stack_vm;",
        "offset": "272",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  def_flags;",
        "offset": "280",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "seqcount_t         write_protect_seq;",
        "offset": "288",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "spinlock_t         arg_lock;",
        "offset": "292",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  start_code;",
        "offset": "296",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  end_code;",
        "offset": "304",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  start_data;",
        "offset": "312",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  end_data;",
        "offset": "320",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  start_brk;",
        "offset": "328",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  brk;",
        "offset": "336",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  start_stack;",
        "offset": "344",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  arg_start;",
        "offset": "352",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  arg_end;",
        "offset": "360",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  env_start;",
        "offset": "368",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  env_end;",
        "offset": "376",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  saved_auxv[50];",
        "offset": "384",
        "size_bytes": "400",
        "referenced_type": null
      },
      {
        "declaration": "struct percpu_counter rss_stat[4];",
        "offset": "784",
        "size_bytes": "96",
        "referenced_type": "percpu_counter"
      },
      {
        "declaration": "struct linux_binfmt * binfmt;",
        "offset": "880",
        "size_bytes": "8",
        "referenced_type": "linux_binfmt"
      },
      {
        "declaration": "mm_context_t       context;",
        "offset": "888",
        "size_bytes": "40",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  flags;",
        "offset": "928",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "spinlock_t         ioctx_lock;",
        "offset": "936",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct kioctx_table * ioctx_table;",
        "offset": "944",
        "size_bytes": "8",
        "referenced_type": "kioctx_table"
      },
      {
        "declaration": "struct task_struct * owner;",
        "offset": "952",
        "size_bytes": "8",
        "referenced_type": "task_struct"
      },
      {
        "declaration": "struct user_namespace * user_ns;",
        "offset": "960",
        "size_bytes": "8",
        "referenced_type": "user_namespace"
      },
      {
        "declaration": "struct file *      exe_file;",
        "offset": "968",
        "size_bytes": "8",
        "referenced_type": "file"
      },
      {
        "declaration": "atomic_t           tlb_flush_pending;",
        "offset": "976",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "atomic_t           tlb_flush_batched;",
        "offset": "980",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct uprobes_state uprobes_state;",
        "offset": "984",
        "size_bytes": "8",
        "referenced_type": "uprobes_state"
      },
      {
        "declaration": "atomic_long_t      hugetlb_usage;",
        "offset": "992",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct work_struct async_put_work;",
        "offset": "1000",
        "size_bytes": "32",
        "referenced_type": "work_struct"
      },
      {
        "declaration": "long unsigned int  ksm_merging_pages;",
        "offset": "1032",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int  ksm_rmap_items;",
        "offset": "1040",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "atomic_long_t      ksm_zero_pages;",
        "offset": "1048",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct list_head list;",
        "offset": "1056",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "long unsigned int bitmap;",
        "offset": "1072",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct mem_cgroup * memcg;",
        "offset": "1080",
        "size_bytes": "8",
        "referenced_type": "mem_cgroup"
      },
      {
        "declaration": "} lru_gen;",
        "offset": "1056",
        "size_bytes": "32",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "0",
        "size_bytes": "1088",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          cpu_bitmap[];",
        "offset": "1088",
        "size_bytes": "0",
        "referenced_type": null
      }
    ],
    "command": {
      "program": "/usr/bin/pahole",
      "args": [
        "--jobs=1",
        "-F",
        "btf",
        "-C",
        "mm_struct",
        "/sys/kernel/btf/vmlinux"
      ],
      "stdout": "struct mm_struct {\n\tstruct {\n\t\tstruct {\n\t\t\tatomic_t   mm_count;             /*     0     4 */\n\t\t} __attribute__((__aligned__(64)));                                       /*     0    64 */\n\n\t\t/* XXX last struct has 60 bytes of padding */\n\n\t\t/* --- cacheline 1 boundary (64 bytes) --- */\n\t\tstruct maple_tree  mm_mt;                /*    64    16 */\n\t\tlong unsigned int  mmap_base;            /*    80     8 */\n\t\tlong unsigned int  mmap_legacy_base;     /*    88     8 */\n\t\tlong unsigned int  task_size;            /*    96     8 */\n\t\tpgd_t *            pgd;                  /*   104     8 */\n\t\tatomic_t           membarrier_state;     /*   112     4 */\n\t\tatomic_t           mm_users;             /*   116     4 */\n\t\tstruct mm_cid *    pcpu_cid;             /*   120     8 */\n\t\t/* --- cacheline 2 boundary (128 bytes) --- */\n\t\tlong unsigned int  mm_cid_next_scan;     /*   128     8 */\n\t\tatomic_long_t      pgtables_bytes;       /*   136     8 */\n\t\tint                map_count;            /*   144     4 */\n\t\tspinlock_t         page_table_lock;      /*   148     4 */\n\t\tstruct rw_semaphore mmap_lock;           /*   152    40 */\n\t\t/* --- cacheline 3 boundary (192 bytes) --- */\n\t\tstruct list_head   mmlist;               /*   192    16 */\n\t\tint                mm_lock_seq;          /*   208     4 */\n\n\t\t/* XXX 4 bytes hole, try to pack */\n\n\t\tlong unsigned int  hiwater_rss;          /*   216     8 */\n\t\tlong unsigned int  hiwater_vm;           /*   224     8 */\n\t\tlong unsigned int  total_vm;             /*   232     8 */\n\t\tlong unsigned int  locked_vm;            /*   240     8 */\n\t\tatomic64_t         pinned_vm;            /*   248     8 */\n\t\t/* --- cacheline 4 boundary (256 bytes) --- */\n\t\tlong unsigned int  data_vm;              /*   256     8 */\n\t\tlong unsigned int  exec_vm;              /*   264     8 */\n\t\tlong unsigned int  stack_vm;             /*   272     8 */\n\t\tlong unsigned int  def_flags;            /*   280     8 */\n\t\tseqcount_t         write_protect_seq;    /*   288     4 */\n\t\tspinlock_t         arg_lock;             /*   292     4 */\n\t\tlong unsigned int  start_code;           /*   296     8 */\n\t\tlong unsigned int  end_code;             /*   304     8 */\n\t\tlong unsigned int  start_data;           /*   312     8 */\n\t\t/* --- cacheline 5 boundary (320 bytes) --- */\n\t\tlong unsigned int  end_data;             /*   320     8 */\n\t\tlong unsigned int  start_brk;            /*   328     8 */\n\t\tlong unsigned int  brk;                  /*   336     8 */\n\t\tlong unsigned int  start_stack;          /*   344     8 */\n\t\tlong unsigned int  arg_start;            /*   352     8 */\n\t\tlong unsigned int  arg_end;              /*   360     8 */\n\t\tlong unsigned int  env_start;            /*   368     8 */\n\t\tlong unsigned int  env_end;              /*   376     8 */\n\t\t/* --- cacheline 6 boundary (384 bytes) --- */\n\t\tlong unsigned int  saved_auxv[50];       /*   384   400 */\n\t\t/* --- cacheline 12 boundary (768 bytes) was 16 bytes ago --- */\n\t\tstruct percpu_counter rss_stat[4];       /*   784    96 */\n\t\t/* --- cacheline 13 boundary (832 bytes) was 48 bytes ago --- */\n\t\tstruct linux_binfmt * binfmt;            /*   880     8 */\n\t\tmm_context_t       context;              /*   888    40 */\n\t\t/* --- cacheline 14 boundary (896 bytes) was 32 bytes ago --- */\n\t\tlong unsigned int  flags;                /*   928     8 */\n\t\tspinlock_t         ioctx_lock;           /*   936     4 */\n\n\t\t/* XXX 4 bytes hole, try to pack */\n\n\t\tstruct kioctx_table * ioctx_table;       /*   944     8 */\n\t\tstruct task_struct * owner;              /*   952     8 */\n\t\t/* --- cacheline 15 boundary (960 bytes) --- */\n\t\tstruct user_namespace * user_ns;         /*   960     8 */\n\t\tstruct file *      exe_file;             /*   968     8 */\n\t\tatomic_t           tlb_flush_pending;    /*   976     4 */\n\t\tatomic_t           tlb_flush_batched;    /*   980     4 */\n\t\tstruct uprobes_state uprobes_state;      /*   984     8 */\n\t\tatomic_long_t      hugetlb_usage;        /*   992     8 */\n\t\tstruct work_struct async_put_work;       /*  1000    32 */\n\t\t/* --- cacheline 16 boundary (1024 bytes) was 8 bytes ago --- */\n\t\tlong unsigned int  ksm_merging_pages;    /*  1032     8 */\n\t\tlong unsigned int  ksm_rmap_items;       /*  1040     8 */\n\t\tatomic_long_t      ksm_zero_pages;       /*  1048     8 */\n\t\tstruct {\n\t\t\tstruct list_head list;           /*  1056    16 */\n\t\t\tlong unsigned int bitmap;        /*  1072     8 */\n\t\t\tstruct mem_cgroup * memcg;       /*  1080     8 */\n\t\t} lru_gen;                               /*  1056    32 */\n\t};                                               /*     0  1088 */\n\t/* --- cacheline 17 boundary (1088 bytes) --- */\n\tlong unsigned int          cpu_bitmap[];         /*  1088     0 */\n\n\t/* size: 1088, cachelines: 17, members: 2 */\n};\n",
      "stderr": "BTF: idx: 70906, Unknown kind 17\nBTF: idx: 70909, Unknown kind 17\nBTF: idx: 70937, Unknown kind 17\nBTF: idx: 70940, Unknown kind 17\nBTF: idx: 70943, Unknown kind 17\nBTF: idx: 70952, Unknown kind 17\nBTF: idx: 70964, Unknown kind 17\nBTF: idx: 71005, Unknown kind 17\nBTF: idx: 71040, Unknown kind 17\nBTF: idx: 71043, Unknown kind 17\nBTF: idx: 71046, Unknown kind 17\nBTF: idx: 71049, Unknown kind 17\nBTF: idx: 71052, Unknown kind 17\nBTF: idx: 71055, Unknown kind 17\nBTF: idx: 71058, Unknown kind 17\nBTF: idx: 71061, Unknown kind 17\nBTF: idx: 71064, Unknown kind 17\nBTF: idx: 71067, Unknown kind 17\nBTF: idx: 71069, Unknown kind 17\nBTF: idx: 71071, Unknown kind 17\nBTF: idx: 71073, Unknown kind 17\nBTF: idx: 71075, Unknown kind 17\nBTF: idx: 71077, Unknown kind 17\nBTF: idx: 71080, Unknown kind 17\nBTF: idx: 71082, Unknown kind 17\nBTF: idx: 71086, Unknown kind 17\nBTF: idx: 71088, Unknown kind 17\nBTF: idx: 71090, Unknown kind 17\nBTF: idx: 71093, Unknown kind 17\nBTF: idx: 71095, Unknown kind 17\nBTF: idx: 71098, Unknown kind 17\nBTF: idx: 71100, Unknown kind 17\nBTF: idx: 71102, Unknown kind 17\nBTF: idx: 71107, Unknown kind 17\nBTF: idx: 71110, Unknown kind 17\nBTF: idx: 71113, Unknown kind 17\nBTF: idx: 71118, Unknown kind 17\nBTF: idx: 71120, Unknown kind 17\nBTF: idx: 71150, Unknown kind 17\nBTF: idx: 71153, Unknown kind 17\nBTF: idx: 71156, Unknown kind 17\nBTF: idx: 71159, Unknown kind 17\nBTF: idx: 71162, Unknown kind 17\nBTF: idx: 71165, Unknown kind 17\nBTF: idx: 71168, Unknown kind 17\nBTF: idx: 71219, Unknown kind 17\nBTF: idx: 71224, Unknown kind 17\nBTF: idx: 71231, Unknown kind 17\nBTF: idx: 71236, Unknown kind 17\nBTF: idx: 71241, Unknown kind 17\nBTF: idx: 71243, Unknown kind 17\nBTF: idx: 71251, Unknown kind 17\nBTF: idx: 71254, Unknown kind 17\nBTF: idx: 71256, Unknown kind 17\nBTF: idx: 71290, Unknown kind 17\nBTF: idx: 71361, Unknown kind 17\nBTF: idx: 71365, Unknown kind 17\nBTF: idx: 71426, Unknown kind 17\nBTF: idx: 71479, Unknown kind 17\nBTF: idx: 71482, Unknown kind 17\nBTF: idx: 71485, Unknown kind 17\nBTF: idx: 71504, Unknown kind 17\nBTF: idx: 71507, Unknown kind 17\nBTF: idx: 71510, Unknown kind 17\nBTF: idx: 71513, Unknown kind 17\nBTF: idx: 71516, Unknown kind 17\nBTF: idx: 71519, Unknown kind 17\nBTF: idx: 71567, Unknown kind 17\nBTF: idx: 71570, Unknown kind 17\nBTF: idx: 71573, Unknown kind 17\nBTF: idx: 71586, Unknown kind 17\nBTF: idx: 71591, Unknown kind 17\nBTF: idx: 71594, Unknown kind 17\nBTF: idx: 71600, Unknown kind 17\nBTF: idx: 71603, Unknown kind 17\nBTF: idx: 71606, Unknown kind 17\nBTF: idx: 71692, Unknown kind 17\nBTF: idx: 71696, Unknown kind 17\nBTF: idx: 71701, Unknown kind 17\nBTF: idx: 71762, Unknown kind 17\nBTF: idx: 71764, Unknown kind 17\nBTF: idx: 71767, Unknown kind 17\nBTF: idx: 71769, Unknown kind 17\nBTF: idx: 71789, Unknown kind 17\nBTF: idx: 71792, Unknown kind 17\nBTF: idx: 72348, Unknown kind 17\nBTF: idx: 72391, Unknown kind 17\nBTF: idx: 72394, Unknown kind 17\nBTF: idx: 72397, Unknown kind 17\nBTF: idx: 72449, Unknown kind 17\nBTF: idx: 72464, Unknown kind 17\nBTF: idx: 72495, Unknown kind 17\nBTF: idx: 72507, Unknown kind 17\nBTF: idx: 72509, Unknown kind 17\nBTF: idx: 72531, Unknown kind 17\nBTF: idx: 72533, Unknown kind 17\nBTF: idx: 72681, Unknown kind 17\nBTF: idx: 72694, Unknown kind 17\nBTF: idx: 72697, Unknown kind 17\nBTF: idx: 72700, Unknown kind 17\nBTF: idx: 72702, Unknown kind 17\nBTF: idx: 72704, Unknown kind 17\nBTF: idx: 72707, Unknown kind 17\nBTF: idx: 72716, Unknown kind 17\nBTF: idx: 72773, Unknown kind 17\nBTF: idx: 72775, Unknown kind 17\nBTF: idx: 72790, Unknown kind 17\nBTF: idx: 72866, Unknown kind 17\nBTF: idx: 72869, Unknown kind 17\nBTF: idx: 72879, Unknown kind 17\nBTF: idx: 72907, Unknown kind 17\nBTF: idx: 72941, Unknown kind 17\nBTF: idx: 72952, Unknown kind 17\nBTF: idx: 73037, Unknown kind 17\nBTF: idx: 73040, Unknown kind 17\nBTF: idx: 73043, Unknown kind 17\nBTF: idx: 73047, Unknown kind 17\nBTF: idx: 73061, Unknown kind 17\nBTF: idx: 73117, Unknown kind 17\nBTF: idx: 73232, Unknown kind 17\nBTF: idx: 73235, Unknown kind 17\nBTF: idx: 73238, Unknown kind 17\nBTF: idx: 73252, Unknown kind 17\nBTF: idx: 73255, Unknown kind 17\nBTF: idx: 73264, Unknown kind 17\nBTF: idx: 73278, Unknown kind 17\nBTF: idx: 73281, Unknown kind 17\nBTF: idx: 73284, Unknown kind 17\nBTF: idx: 73297, Unknown kind 17\nBTF: idx: 77114, Unknown kind 17\nBTF: idx: 77121, Unknown kind 17\nBTF: idx: 81080, Unknown kind 17\nBTF: idx: 81082, Unknown kind 17\nBTF: idx: 81085, Unknown kind 17\nBTF: idx: 81087, Unknown kind 17\nBTF: idx: 81089, Unknown kind 17\nBTF: idx: 81092, Unknown kind 17\nBTF: idx: 130656, Unknown kind 17\nBTF: idx: 130917, Unknown kind 17\nBTF: idx: 130919, Unknown kind 17\nBTF: idx: 130921, Unknown kind 17\nBTF: idx: 130990, Unknown kind 17\n",
      "exit_code": 0,
      "timed_out": false,
      "output_truncated": false,
      "successful": true
    },
    "warnings": [
      "pahole emitted diagnostics: treat this report as partial and inspect stderr. Unsupported BTF kinds may require a newer pahole/libbpf; missing types or annotations are not proof of kernel absence."
    ],
    "limitations": [
      "Type metadata only: no live object values, kernel addresses, memory reads, pointer dereferencing or selected-PID task_struct lookup.",
      "Offsets vary with kernel build, configuration, compiler, architecture and layout randomization; they are not a stable ABI.",
      "Member annotations are preserved as printed by pahole. Nested types, unions and bitfields can overlap; do not sum member sizes. Unparsed lines remain in the full layout.",
      "Cacheline counts and boundaries in pahole output use the tool's rendering assumptions, not measured hardware cache topology.",
      "Source metadata is checked before/after, not an atomic content snapshot. One inspection at a time; each layout command is bounded to 5s, 1 MiB stdout and 32 KiB stderr; sources to 512 MiB."
    ]
  },
  "files_struct": {
    "schema_version": 1,
    "type_name": "files_struct",
    "captured_unix_ms": "1798034597764",
    "collector_kernel_release": "6.12.76-linuxkit",
    "collector_architecture": "aarch64",
    "tool_version": "v1.24",
    "source": {
      "path": "/sys/kernel/btf/vmlinux",
      "format": "btf",
      "file_bytes": "6334868",
      "device": "74",
      "inode": "643",
      "relationship_to_running_kernel": "Standard running-kernel BTF sysfs source in the collector's mount namespace; not an independent build-ID verification."
    },
    "size_bytes": "704",
    "members": [
      {
        "declaration": "atomic_t                   count;",
        "offset": "0",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "bool                       resize_in_progress;",
        "offset": "4",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "wait_queue_head_t          resize_wait;",
        "offset": "8",
        "size_bytes": "24",
        "referenced_type": null
      },
      {
        "declaration": "struct fdtable *           fdt;",
        "offset": "32",
        "size_bytes": "8",
        "referenced_type": "fdtable"
      },
      {
        "declaration": "struct fdtable             fdtab;",
        "offset": "40",
        "size_bytes": "56",
        "referenced_type": "fdtable"
      },
      {
        "declaration": "spinlock_t                 file_lock __attribute__((__aligned__(64)));",
        "offset": "128",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               next_fd;",
        "offset": "132",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          close_on_exec_init[1];",
        "offset": "136",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          open_fds_init[1];",
        "offset": "144",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          full_fds_bits_init[1];",
        "offset": "152",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct file *              fd_array[64];",
        "offset": "160",
        "size_bytes": "512",
        "referenced_type": "file"
      }
    ],
    "command": {
      "program": "/usr/bin/pahole",
      "args": [
        "--jobs=1",
        "-F",
        "btf",
        "-C",
        "files_struct",
        "/sys/kernel/btf/vmlinux"
      ],
      "stdout": "struct files_struct {\n\tatomic_t                   count;                /*     0     4 */\n\tbool                       resize_in_progress;   /*     4     1 */\n\n\t/* XXX 3 bytes hole, try to pack */\n\n\twait_queue_head_t          resize_wait;          /*     8    24 */\n\tstruct fdtable *           fdt;                  /*    32     8 */\n\tstruct fdtable             fdtab;                /*    40    56 */\n\n\t/* XXX 32 bytes hole, try to pack */\n\n\t/* --- cacheline 2 boundary (128 bytes) --- */\n\tspinlock_t                 file_lock __attribute__((__aligned__(64))); /*   128     4 */\n\tunsigned int               next_fd;              /*   132     4 */\n\tlong unsigned int          close_on_exec_init[1]; /*   136     8 */\n\tlong unsigned int          open_fds_init[1];     /*   144     8 */\n\tlong unsigned int          full_fds_bits_init[1]; /*   152     8 */\n\tstruct file *              fd_array[64];         /*   160   512 */\n\n\t/* size: 704, cachelines: 11, members: 11 */\n\t/* sum members: 637, holes: 2, sum holes: 35 */\n\t/* padding: 32 */\n\t/* forced alignments: 1, forced holes: 1, sum forced holes: 32 */\n} __attribute__((__aligned__(64)));\n",
      "stderr": "BTF: idx: 70906, Unknown kind 17\nBTF: idx: 70909, Unknown kind 17\nBTF: idx: 70937, Unknown kind 17\nBTF: idx: 70940, Unknown kind 17\nBTF: idx: 70943, Unknown kind 17\nBTF: idx: 70952, Unknown kind 17\nBTF: idx: 70964, Unknown kind 17\nBTF: idx: 71005, Unknown kind 17\nBTF: idx: 71040, Unknown kind 17\nBTF: idx: 71043, Unknown kind 17\nBTF: idx: 71046, Unknown kind 17\nBTF: idx: 71049, Unknown kind 17\nBTF: idx: 71052, Unknown kind 17\nBTF: idx: 71055, Unknown kind 17\nBTF: idx: 71058, Unknown kind 17\nBTF: idx: 71061, Unknown kind 17\nBTF: idx: 71064, Unknown kind 17\nBTF: idx: 71067, Unknown kind 17\nBTF: idx: 71069, Unknown kind 17\nBTF: idx: 71071, Unknown kind 17\nBTF: idx: 71073, Unknown kind 17\nBTF: idx: 71075, Unknown kind 17\nBTF: idx: 71077, Unknown kind 17\nBTF: idx: 71080, Unknown kind 17\nBTF: idx: 71082, Unknown kind 17\nBTF: idx: 71086, Unknown kind 17\nBTF: idx: 71088, Unknown kind 17\nBTF: idx: 71090, Unknown kind 17\nBTF: idx: 71093, Unknown kind 17\nBTF: idx: 71095, Unknown kind 17\nBTF: idx: 71098, Unknown kind 17\nBTF: idx: 71100, Unknown kind 17\nBTF: idx: 71102, Unknown kind 17\nBTF: idx: 71107, Unknown kind 17\nBTF: idx: 71110, Unknown kind 17\nBTF: idx: 71113, Unknown kind 17\nBTF: idx: 71118, Unknown kind 17\nBTF: idx: 71120, Unknown kind 17\nBTF: idx: 71150, Unknown kind 17\nBTF: idx: 71153, Unknown kind 17\nBTF: idx: 71156, Unknown kind 17\nBTF: idx: 71159, Unknown kind 17\nBTF: idx: 71162, Unknown kind 17\nBTF: idx: 71165, Unknown kind 17\nBTF: idx: 71168, Unknown kind 17\nBTF: idx: 71219, Unknown kind 17\nBTF: idx: 71224, Unknown kind 17\nBTF: idx: 71231, Unknown kind 17\nBTF: idx: 71236, Unknown kind 17\nBTF: idx: 71241, Unknown kind 17\nBTF: idx: 71243, Unknown kind 17\nBTF: idx: 71251, Unknown kind 17\nBTF: idx: 71254, Unknown kind 17\nBTF: idx: 71256, Unknown kind 17\nBTF: idx: 71290, Unknown kind 17\nBTF: idx: 71361, Unknown kind 17\nBTF: idx: 71365, Unknown kind 17\nBTF: idx: 71426, Unknown kind 17\nBTF: idx: 71479, Unknown kind 17\nBTF: idx: 71482, Unknown kind 17\nBTF: idx: 71485, Unknown kind 17\nBTF: idx: 71504, Unknown kind 17\nBTF: idx: 71507, Unknown kind 17\nBTF: idx: 71510, Unknown kind 17\nBTF: idx: 71513, Unknown kind 17\nBTF: idx: 71516, Unknown kind 17\nBTF: idx: 71519, Unknown kind 17\nBTF: idx: 71567, Unknown kind 17\nBTF: idx: 71570, Unknown kind 17\nBTF: idx: 71573, Unknown kind 17\nBTF: idx: 71586, Unknown kind 17\nBTF: idx: 71591, Unknown kind 17\nBTF: idx: 71594, Unknown kind 17\nBTF: idx: 71600, Unknown kind 17\nBTF: idx: 71603, Unknown kind 17\nBTF: idx: 71606, Unknown kind 17\nBTF: idx: 71692, Unknown kind 17\nBTF: idx: 71696, Unknown kind 17\nBTF: idx: 71701, Unknown kind 17\nBTF: idx: 71762, Unknown kind 17\nBTF: idx: 71764, Unknown kind 17\nBTF: idx: 71767, Unknown kind 17\nBTF: idx: 71769, Unknown kind 17\nBTF: idx: 71789, Unknown kind 17\nBTF: idx: 71792, Unknown kind 17\nBTF: idx: 72348, Unknown kind 17\nBTF: idx: 72391, Unknown kind 17\nBTF: idx: 72394, Unknown kind 17\nBTF: idx: 72397, Unknown kind 17\nBTF: idx: 72449, Unknown kind 17\nBTF: idx: 72464, Unknown kind 17\nBTF: idx: 72495, Unknown kind 17\nBTF: idx: 72507, Unknown kind 17\nBTF: idx: 72509, Unknown kind 17\nBTF: idx: 72531, Unknown kind 17\nBTF: idx: 72533, Unknown kind 17\nBTF: idx: 72681, Unknown kind 17\nBTF: idx: 72694, Unknown kind 17\nBTF: idx: 72697, Unknown kind 17\nBTF: idx: 72700, Unknown kind 17\nBTF: idx: 72702, Unknown kind 17\nBTF: idx: 72704, Unknown kind 17\nBTF: idx: 72707, Unknown kind 17\nBTF: idx: 72716, Unknown kind 17\nBTF: idx: 72773, Unknown kind 17\nBTF: idx: 72775, Unknown kind 17\nBTF: idx: 72790, Unknown kind 17\nBTF: idx: 72866, Unknown kind 17\nBTF: idx: 72869, Unknown kind 17\nBTF: idx: 72879, Unknown kind 17\nBTF: idx: 72907, Unknown kind 17\nBTF: idx: 72941, Unknown kind 17\nBTF: idx: 72952, Unknown kind 17\nBTF: idx: 73037, Unknown kind 17\nBTF: idx: 73040, Unknown kind 17\nBTF: idx: 73043, Unknown kind 17\nBTF: idx: 73047, Unknown kind 17\nBTF: idx: 73061, Unknown kind 17\nBTF: idx: 73117, Unknown kind 17\nBTF: idx: 73232, Unknown kind 17\nBTF: idx: 73235, Unknown kind 17\nBTF: idx: 73238, Unknown kind 17\nBTF: idx: 73252, Unknown kind 17\nBTF: idx: 73255, Unknown kind 17\nBTF: idx: 73264, Unknown kind 17\nBTF: idx: 73278, Unknown kind 17\nBTF: idx: 73281, Unknown kind 17\nBTF: idx: 73284, Unknown kind 17\nBTF: idx: 73297, Unknown kind 17\nBTF: idx: 77114, Unknown kind 17\nBTF: idx: 77121, Unknown kind 17\nBTF: idx: 81080, Unknown kind 17\nBTF: idx: 81082, Unknown kind 17\nBTF: idx: 81085, Unknown kind 17\nBTF: idx: 81087, Unknown kind 17\nBTF: idx: 81089, Unknown kind 17\nBTF: idx: 81092, Unknown kind 17\nBTF: idx: 130656, Unknown kind 17\nBTF: idx: 130917, Unknown kind 17\nBTF: idx: 130919, Unknown kind 17\nBTF: idx: 130921, Unknown kind 17\nBTF: idx: 130990, Unknown kind 17\n",
      "exit_code": 0,
      "timed_out": false,
      "output_truncated": false,
      "successful": true
    },
    "warnings": [
      "pahole emitted diagnostics: treat this report as partial and inspect stderr. Unsupported BTF kinds may require a newer pahole/libbpf; missing types or annotations are not proof of kernel absence."
    ],
    "limitations": [
      "Type metadata only: no live object values, kernel addresses, memory reads, pointer dereferencing or selected-PID task_struct lookup.",
      "Offsets vary with kernel build, configuration, compiler, architecture and layout randomization; they are not a stable ABI.",
      "Member annotations are preserved as printed by pahole. Nested types, unions and bitfields can overlap; do not sum member sizes. Unparsed lines remain in the full layout.",
      "Cacheline counts and boundaries in pahole output use the tool's rendering assumptions, not measured hardware cache topology.",
      "Source metadata is checked before/after, not an atomic content snapshot. One inspection at a time; each layout command is bounded to 5s, 1 MiB stdout and 32 KiB stderr; sources to 512 MiB."
    ]
  },
  "fdtable": {
    "schema_version": 1,
    "type_name": "fdtable",
    "captured_unix_ms": "1798034597804",
    "collector_kernel_release": "6.12.76-linuxkit",
    "collector_architecture": "aarch64",
    "tool_version": "v1.24",
    "source": {
      "path": "/sys/kernel/btf/vmlinux",
      "format": "btf",
      "file_bytes": "6334868",
      "device": "74",
      "inode": "643",
      "relationship_to_running_kernel": "Standard running-kernel BTF sysfs source in the collector's mount namespace; not an independent build-ID verification."
    },
    "size_bytes": "56",
    "members": [
      {
        "declaration": "unsigned int               max_fds;",
        "offset": "0",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct file * *            fd;",
        "offset": "8",
        "size_bytes": "8",
        "referenced_type": "file"
      },
      {
        "declaration": "long unsigned int *        close_on_exec;",
        "offset": "16",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int *        open_fds;",
        "offset": "24",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int *        full_fds_bits;",
        "offset": "32",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct callback_head       rcu;",
        "offset": "40",
        "size_bytes": "16",
        "referenced_type": "callback_head"
      }
    ],
    "command": {
      "program": "/usr/bin/pahole",
      "args": [
        "--jobs=1",
        "-F",
        "btf",
        "-C",
        "fdtable",
        "/sys/kernel/btf/vmlinux"
      ],
      "stdout": "struct fdtable {\n\tunsigned int               max_fds;              /*     0     4 */\n\n\t/* XXX 4 bytes hole, try to pack */\n\n\tstruct file * *            fd;                   /*     8     8 */\n\tlong unsigned int *        close_on_exec;        /*    16     8 */\n\tlong unsigned int *        open_fds;             /*    24     8 */\n\tlong unsigned int *        full_fds_bits;        /*    32     8 */\n\tstruct callback_head       rcu;                  /*    40    16 */\n\n\t/* size: 56, cachelines: 1, members: 6 */\n\t/* sum members: 52, holes: 1, sum holes: 4 */\n\t/* last cacheline: 56 bytes */\n};\n",
      "stderr": "BTF: idx: 70906, Unknown kind 17\nBTF: idx: 70909, Unknown kind 17\nBTF: idx: 70937, Unknown kind 17\nBTF: idx: 70940, Unknown kind 17\nBTF: idx: 70943, Unknown kind 17\nBTF: idx: 70952, Unknown kind 17\nBTF: idx: 70964, Unknown kind 17\nBTF: idx: 71005, Unknown kind 17\nBTF: idx: 71040, Unknown kind 17\nBTF: idx: 71043, Unknown kind 17\nBTF: idx: 71046, Unknown kind 17\nBTF: idx: 71049, Unknown kind 17\nBTF: idx: 71052, Unknown kind 17\nBTF: idx: 71055, Unknown kind 17\nBTF: idx: 71058, Unknown kind 17\nBTF: idx: 71061, Unknown kind 17\nBTF: idx: 71064, Unknown kind 17\nBTF: idx: 71067, Unknown kind 17\nBTF: idx: 71069, Unknown kind 17\nBTF: idx: 71071, Unknown kind 17\nBTF: idx: 71073, Unknown kind 17\nBTF: idx: 71075, Unknown kind 17\nBTF: idx: 71077, Unknown kind 17\nBTF: idx: 71080, Unknown kind 17\nBTF: idx: 71082, Unknown kind 17\nBTF: idx: 71086, Unknown kind 17\nBTF: idx: 71088, Unknown kind 17\nBTF: idx: 71090, Unknown kind 17\nBTF: idx: 71093, Unknown kind 17\nBTF: idx: 71095, Unknown kind 17\nBTF: idx: 71098, Unknown kind 17\nBTF: idx: 71100, Unknown kind 17\nBTF: idx: 71102, Unknown kind 17\nBTF: idx: 71107, Unknown kind 17\nBTF: idx: 71110, Unknown kind 17\nBTF: idx: 71113, Unknown kind 17\nBTF: idx: 71118, Unknown kind 17\nBTF: idx: 71120, Unknown kind 17\nBTF: idx: 71150, Unknown kind 17\nBTF: idx: 71153, Unknown kind 17\nBTF: idx: 71156, Unknown kind 17\nBTF: idx: 71159, Unknown kind 17\nBTF: idx: 71162, Unknown kind 17\nBTF: idx: 71165, Unknown kind 17\nBTF: idx: 71168, Unknown kind 17\nBTF: idx: 71219, Unknown kind 17\nBTF: idx: 71224, Unknown kind 17\nBTF: idx: 71231, Unknown kind 17\nBTF: idx: 71236, Unknown kind 17\nBTF: idx: 71241, Unknown kind 17\nBTF: idx: 71243, Unknown kind 17\nBTF: idx: 71251, Unknown kind 17\nBTF: idx: 71254, Unknown kind 17\nBTF: idx: 71256, Unknown kind 17\nBTF: idx: 71290, Unknown kind 17\nBTF: idx: 71361, Unknown kind 17\nBTF: idx: 71365, Unknown kind 17\nBTF: idx: 71426, Unknown kind 17\nBTF: idx: 71479, Unknown kind 17\nBTF: idx: 71482, Unknown kind 17\nBTF: idx: 71485, Unknown kind 17\nBTF: idx: 71504, Unknown kind 17\nBTF: idx: 71507, Unknown kind 17\nBTF: idx: 71510, Unknown kind 17\nBTF: idx: 71513, Unknown kind 17\nBTF: idx: 71516, Unknown kind 17\nBTF: idx: 71519, Unknown kind 17\nBTF: idx: 71567, Unknown kind 17\nBTF: idx: 71570, Unknown kind 17\nBTF: idx: 71573, Unknown kind 17\nBTF: idx: 71586, Unknown kind 17\nBTF: idx: 71591, Unknown kind 17\nBTF: idx: 71594, Unknown kind 17\nBTF: idx: 71600, Unknown kind 17\nBTF: idx: 71603, Unknown kind 17\nBTF: idx: 71606, Unknown kind 17\nBTF: idx: 71692, Unknown kind 17\nBTF: idx: 71696, Unknown kind 17\nBTF: idx: 71701, Unknown kind 17\nBTF: idx: 71762, Unknown kind 17\nBTF: idx: 71764, Unknown kind 17\nBTF: idx: 71767, Unknown kind 17\nBTF: idx: 71769, Unknown kind 17\nBTF: idx: 71789, Unknown kind 17\nBTF: idx: 71792, Unknown kind 17\nBTF: idx: 72348, Unknown kind 17\nBTF: idx: 72391, Unknown kind 17\nBTF: idx: 72394, Unknown kind 17\nBTF: idx: 72397, Unknown kind 17\nBTF: idx: 72449, Unknown kind 17\nBTF: idx: 72464, Unknown kind 17\nBTF: idx: 72495, Unknown kind 17\nBTF: idx: 72507, Unknown kind 17\nBTF: idx: 72509, Unknown kind 17\nBTF: idx: 72531, Unknown kind 17\nBTF: idx: 72533, Unknown kind 17\nBTF: idx: 72681, Unknown kind 17\nBTF: idx: 72694, Unknown kind 17\nBTF: idx: 72697, Unknown kind 17\nBTF: idx: 72700, Unknown kind 17\nBTF: idx: 72702, Unknown kind 17\nBTF: idx: 72704, Unknown kind 17\nBTF: idx: 72707, Unknown kind 17\nBTF: idx: 72716, Unknown kind 17\nBTF: idx: 72773, Unknown kind 17\nBTF: idx: 72775, Unknown kind 17\nBTF: idx: 72790, Unknown kind 17\nBTF: idx: 72866, Unknown kind 17\nBTF: idx: 72869, Unknown kind 17\nBTF: idx: 72879, Unknown kind 17\nBTF: idx: 72907, Unknown kind 17\nBTF: idx: 72941, Unknown kind 17\nBTF: idx: 72952, Unknown kind 17\nBTF: idx: 73037, Unknown kind 17\nBTF: idx: 73040, Unknown kind 17\nBTF: idx: 73043, Unknown kind 17\nBTF: idx: 73047, Unknown kind 17\nBTF: idx: 73061, Unknown kind 17\nBTF: idx: 73117, Unknown kind 17\nBTF: idx: 73232, Unknown kind 17\nBTF: idx: 73235, Unknown kind 17\nBTF: idx: 73238, Unknown kind 17\nBTF: idx: 73252, Unknown kind 17\nBTF: idx: 73255, Unknown kind 17\nBTF: idx: 73264, Unknown kind 17\nBTF: idx: 73278, Unknown kind 17\nBTF: idx: 73281, Unknown kind 17\nBTF: idx: 73284, Unknown kind 17\nBTF: idx: 73297, Unknown kind 17\nBTF: idx: 77114, Unknown kind 17\nBTF: idx: 77121, Unknown kind 17\nBTF: idx: 81080, Unknown kind 17\nBTF: idx: 81082, Unknown kind 17\nBTF: idx: 81085, Unknown kind 17\nBTF: idx: 81087, Unknown kind 17\nBTF: idx: 81089, Unknown kind 17\nBTF: idx: 81092, Unknown kind 17\nBTF: idx: 130656, Unknown kind 17\nBTF: idx: 130917, Unknown kind 17\nBTF: idx: 130919, Unknown kind 17\nBTF: idx: 130921, Unknown kind 17\nBTF: idx: 130990, Unknown kind 17\n",
      "exit_code": 0,
      "timed_out": false,
      "output_truncated": false,
      "successful": true
    },
    "warnings": [
      "pahole emitted diagnostics: treat this report as partial and inspect stderr. Unsupported BTF kinds may require a newer pahole/libbpf; missing types or annotations are not proof of kernel absence."
    ],
    "limitations": [
      "Type metadata only: no live object values, kernel addresses, memory reads, pointer dereferencing or selected-PID task_struct lookup.",
      "Offsets vary with kernel build, configuration, compiler, architecture and layout randomization; they are not a stable ABI.",
      "Member annotations are preserved as printed by pahole. Nested types, unions and bitfields can overlap; do not sum member sizes. Unparsed lines remain in the full layout.",
      "Cacheline counts and boundaries in pahole output use the tool's rendering assumptions, not measured hardware cache topology.",
      "Source metadata is checked before/after, not an atomic content snapshot. One inspection at a time; each layout command is bounded to 5s, 1 MiB stdout and 32 KiB stderr; sources to 512 MiB."
    ]
  },
  "file": {
    "schema_version": 1,
    "type_name": "file",
    "captured_unix_ms": "1798034597844",
    "collector_kernel_release": "6.12.76-linuxkit",
    "collector_architecture": "aarch64",
    "tool_version": "v1.24",
    "source": {
      "path": "/sys/kernel/btf/vmlinux",
      "format": "btf",
      "file_bytes": "6334868",
      "device": "74",
      "inode": "643",
      "relationship_to_running_kernel": "Standard running-kernel BTF sysfs source in the collector's mount namespace; not an independent build-ID verification."
    },
    "size_bytes": "184",
    "members": [
      {
        "declaration": "atomic_long_t              f_count;",
        "offset": "0",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "spinlock_t                 f_lock;",
        "offset": "8",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "fmode_t                    f_mode;",
        "offset": "12",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "const struct file_operations  * f_op;",
        "offset": "16",
        "size_bytes": "8",
        "referenced_type": "file_operations"
      },
      {
        "declaration": "struct address_space *     f_mapping;",
        "offset": "24",
        "size_bytes": "8",
        "referenced_type": "address_space"
      },
      {
        "declaration": "void *                     private_data;",
        "offset": "32",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct inode *             f_inode;",
        "offset": "40",
        "size_bytes": "8",
        "referenced_type": "inode"
      },
      {
        "declaration": "unsigned int               f_flags;",
        "offset": "48",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               f_iocb_flags;",
        "offset": "52",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "const struct cred  *       f_cred;",
        "offset": "56",
        "size_bytes": "8",
        "referenced_type": "cred"
      },
      {
        "declaration": "struct path                f_path;",
        "offset": "64",
        "size_bytes": "16",
        "referenced_type": "path"
      },
      {
        "declaration": "struct mutex       f_pos_lock;",
        "offset": "80",
        "size_bytes": "32",
        "referenced_type": "mutex"
      },
      {
        "declaration": "u64                f_pipe;",
        "offset": "80",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "80",
        "size_bytes": "32",
        "referenced_type": null
      },
      {
        "declaration": "loff_t                     f_pos;",
        "offset": "112",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "void *                     f_security;",
        "offset": "120",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct fown_struct *       f_owner;",
        "offset": "128",
        "size_bytes": "8",
        "referenced_type": "fown_struct"
      },
      {
        "declaration": "errseq_t                   f_wb_err;",
        "offset": "136",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "errseq_t                   f_sb_err;",
        "offset": "140",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct hlist_head *        f_ep;",
        "offset": "144",
        "size_bytes": "8",
        "referenced_type": "hlist_head"
      },
      {
        "declaration": "struct callback_head f_task_work;",
        "offset": "152",
        "size_bytes": "16",
        "referenced_type": "callback_head"
      },
      {
        "declaration": "struct llist_node  f_llist;",
        "offset": "152",
        "size_bytes": "8",
        "referenced_type": "llist_node"
      },
      {
        "declaration": "struct file_ra_state f_ra;",
        "offset": "152",
        "size_bytes": "32",
        "referenced_type": "file_ra_state"
      },
      {
        "declaration": "freeptr_t          f_freeptr;",
        "offset": "152",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "152",
        "size_bytes": "32",
        "referenced_type": null
      }
    ],
    "command": {
      "program": "/usr/bin/pahole",
      "args": [
        "--jobs=1",
        "-F",
        "btf",
        "-C",
        "file",
        "/sys/kernel/btf/vmlinux"
      ],
      "stdout": "struct file {\n\tatomic_long_t              f_count;              /*     0     8 */\n\tspinlock_t                 f_lock;               /*     8     4 */\n\tfmode_t                    f_mode;               /*    12     4 */\n\tconst struct file_operations  * f_op;            /*    16     8 */\n\tstruct address_space *     f_mapping;            /*    24     8 */\n\tvoid *                     private_data;         /*    32     8 */\n\tstruct inode *             f_inode;              /*    40     8 */\n\tunsigned int               f_flags;              /*    48     4 */\n\tunsigned int               f_iocb_flags;         /*    52     4 */\n\tconst struct cred  *       f_cred;               /*    56     8 */\n\t/* --- cacheline 1 boundary (64 bytes) --- */\n\tstruct path                f_path;               /*    64    16 */\n\tunion {\n\t\tstruct mutex       f_pos_lock;           /*    80    32 */\n\t\tu64                f_pipe;               /*    80     8 */\n\t};                                               /*    80    32 */\n\tloff_t                     f_pos;                /*   112     8 */\n\tvoid *                     f_security;           /*   120     8 */\n\t/* --- cacheline 2 boundary (128 bytes) --- */\n\tstruct fown_struct *       f_owner;              /*   128     8 */\n\terrseq_t                   f_wb_err;             /*   136     4 */\n\terrseq_t                   f_sb_err;             /*   140     4 */\n\tstruct hlist_head *        f_ep;                 /*   144     8 */\n\tunion {\n\t\tstruct callback_head f_task_work;        /*   152    16 */\n\t\tstruct llist_node  f_llist;              /*   152     8 */\n\t\tstruct file_ra_state f_ra;               /*   152    32 */\n\t\tfreeptr_t          f_freeptr;            /*   152     8 */\n\t};                                               /*   152    32 */\n\n\t/* size: 184, cachelines: 3, members: 19 */\n\t/* last cacheline: 56 bytes */\n};\n",
      "stderr": "BTF: idx: 70906, Unknown kind 17\nBTF: idx: 70909, Unknown kind 17\nBTF: idx: 70937, Unknown kind 17\nBTF: idx: 70940, Unknown kind 17\nBTF: idx: 70943, Unknown kind 17\nBTF: idx: 70952, Unknown kind 17\nBTF: idx: 70964, Unknown kind 17\nBTF: idx: 71005, Unknown kind 17\nBTF: idx: 71040, Unknown kind 17\nBTF: idx: 71043, Unknown kind 17\nBTF: idx: 71046, Unknown kind 17\nBTF: idx: 71049, Unknown kind 17\nBTF: idx: 71052, Unknown kind 17\nBTF: idx: 71055, Unknown kind 17\nBTF: idx: 71058, Unknown kind 17\nBTF: idx: 71061, Unknown kind 17\nBTF: idx: 71064, Unknown kind 17\nBTF: idx: 71067, Unknown kind 17\nBTF: idx: 71069, Unknown kind 17\nBTF: idx: 71071, Unknown kind 17\nBTF: idx: 71073, Unknown kind 17\nBTF: idx: 71075, Unknown kind 17\nBTF: idx: 71077, Unknown kind 17\nBTF: idx: 71080, Unknown kind 17\nBTF: idx: 71082, Unknown kind 17\nBTF: idx: 71086, Unknown kind 17\nBTF: idx: 71088, Unknown kind 17\nBTF: idx: 71090, Unknown kind 17\nBTF: idx: 71093, Unknown kind 17\nBTF: idx: 71095, Unknown kind 17\nBTF: idx: 71098, Unknown kind 17\nBTF: idx: 71100, Unknown kind 17\nBTF: idx: 71102, Unknown kind 17\nBTF: idx: 71107, Unknown kind 17\nBTF: idx: 71110, Unknown kind 17\nBTF: idx: 71113, Unknown kind 17\nBTF: idx: 71118, Unknown kind 17\nBTF: idx: 71120, Unknown kind 17\nBTF: idx: 71150, Unknown kind 17\nBTF: idx: 71153, Unknown kind 17\nBTF: idx: 71156, Unknown kind 17\nBTF: idx: 71159, Unknown kind 17\nBTF: idx: 71162, Unknown kind 17\nBTF: idx: 71165, Unknown kind 17\nBTF: idx: 71168, Unknown kind 17\nBTF: idx: 71219, Unknown kind 17\nBTF: idx: 71224, Unknown kind 17\nBTF: idx: 71231, Unknown kind 17\nBTF: idx: 71236, Unknown kind 17\nBTF: idx: 71241, Unknown kind 17\nBTF: idx: 71243, Unknown kind 17\nBTF: idx: 71251, Unknown kind 17\nBTF: idx: 71254, Unknown kind 17\nBTF: idx: 71256, Unknown kind 17\nBTF: idx: 71290, Unknown kind 17\nBTF: idx: 71361, Unknown kind 17\nBTF: idx: 71365, Unknown kind 17\nBTF: idx: 71426, Unknown kind 17\nBTF: idx: 71479, Unknown kind 17\nBTF: idx: 71482, Unknown kind 17\nBTF: idx: 71485, Unknown kind 17\nBTF: idx: 71504, Unknown kind 17\nBTF: idx: 71507, Unknown kind 17\nBTF: idx: 71510, Unknown kind 17\nBTF: idx: 71513, Unknown kind 17\nBTF: idx: 71516, Unknown kind 17\nBTF: idx: 71519, Unknown kind 17\nBTF: idx: 71567, Unknown kind 17\nBTF: idx: 71570, Unknown kind 17\nBTF: idx: 71573, Unknown kind 17\nBTF: idx: 71586, Unknown kind 17\nBTF: idx: 71591, Unknown kind 17\nBTF: idx: 71594, Unknown kind 17\nBTF: idx: 71600, Unknown kind 17\nBTF: idx: 71603, Unknown kind 17\nBTF: idx: 71606, Unknown kind 17\nBTF: idx: 71692, Unknown kind 17\nBTF: idx: 71696, Unknown kind 17\nBTF: idx: 71701, Unknown kind 17\nBTF: idx: 71762, Unknown kind 17\nBTF: idx: 71764, Unknown kind 17\nBTF: idx: 71767, Unknown kind 17\nBTF: idx: 71769, Unknown kind 17\nBTF: idx: 71789, Unknown kind 17\nBTF: idx: 71792, Unknown kind 17\nBTF: idx: 72348, Unknown kind 17\nBTF: idx: 72391, Unknown kind 17\nBTF: idx: 72394, Unknown kind 17\nBTF: idx: 72397, Unknown kind 17\nBTF: idx: 72449, Unknown kind 17\nBTF: idx: 72464, Unknown kind 17\nBTF: idx: 72495, Unknown kind 17\nBTF: idx: 72507, Unknown kind 17\nBTF: idx: 72509, Unknown kind 17\nBTF: idx: 72531, Unknown kind 17\nBTF: idx: 72533, Unknown kind 17\nBTF: idx: 72681, Unknown kind 17\nBTF: idx: 72694, Unknown kind 17\nBTF: idx: 72697, Unknown kind 17\nBTF: idx: 72700, Unknown kind 17\nBTF: idx: 72702, Unknown kind 17\nBTF: idx: 72704, Unknown kind 17\nBTF: idx: 72707, Unknown kind 17\nBTF: idx: 72716, Unknown kind 17\nBTF: idx: 72773, Unknown kind 17\nBTF: idx: 72775, Unknown kind 17\nBTF: idx: 72790, Unknown kind 17\nBTF: idx: 72866, Unknown kind 17\nBTF: idx: 72869, Unknown kind 17\nBTF: idx: 72879, Unknown kind 17\nBTF: idx: 72907, Unknown kind 17\nBTF: idx: 72941, Unknown kind 17\nBTF: idx: 72952, Unknown kind 17\nBTF: idx: 73037, Unknown kind 17\nBTF: idx: 73040, Unknown kind 17\nBTF: idx: 73043, Unknown kind 17\nBTF: idx: 73047, Unknown kind 17\nBTF: idx: 73061, Unknown kind 17\nBTF: idx: 73117, Unknown kind 17\nBTF: idx: 73232, Unknown kind 17\nBTF: idx: 73235, Unknown kind 17\nBTF: idx: 73238, Unknown kind 17\nBTF: idx: 73252, Unknown kind 17\nBTF: idx: 73255, Unknown kind 17\nBTF: idx: 73264, Unknown kind 17\nBTF: idx: 73278, Unknown kind 17\nBTF: idx: 73281, Unknown kind 17\nBTF: idx: 73284, Unknown kind 17\nBTF: idx: 73297, Unknown kind 17\nBTF: idx: 77114, Unknown kind 17\nBTF: idx: 77121, Unknown kind 17\nBTF: idx: 81080, Unknown kind 17\nBTF: idx: 81082, Unknown kind 17\nBTF: idx: 81085, Unknown kind 17\nBTF: idx: 81087, Unknown kind 17\nBTF: idx: 81089, Unknown kind 17\nBTF: idx: 81092, Unknown kind 17\nBTF: idx: 130656, Unknown kind 17\nBTF: idx: 130917, Unknown kind 17\nBTF: idx: 130919, Unknown kind 17\nBTF: idx: 130921, Unknown kind 17\nBTF: idx: 130990, Unknown kind 17\n",
      "exit_code": 0,
      "timed_out": false,
      "output_truncated": false,
      "successful": true
    },
    "warnings": [
      "pahole emitted diagnostics: treat this report as partial and inspect stderr. Unsupported BTF kinds may require a newer pahole/libbpf; missing types or annotations are not proof of kernel absence."
    ],
    "limitations": [
      "Type metadata only: no live object values, kernel addresses, memory reads, pointer dereferencing or selected-PID task_struct lookup.",
      "Offsets vary with kernel build, configuration, compiler, architecture and layout randomization; they are not a stable ABI.",
      "Member annotations are preserved as printed by pahole. Nested types, unions and bitfields can overlap; do not sum member sizes. Unparsed lines remain in the full layout.",
      "Cacheline counts and boundaries in pahole output use the tool's rendering assumptions, not measured hardware cache topology.",
      "Source metadata is checked before/after, not an atomic content snapshot. One inspection at a time; each layout command is bounded to 5s, 1 MiB stdout and 32 KiB stderr; sources to 512 MiB."
    ]
  },
  "inode": {
    "schema_version": 1,
    "type_name": "inode",
    "captured_unix_ms": "1798034597885",
    "collector_kernel_release": "6.12.76-linuxkit",
    "collector_architecture": "aarch64",
    "tool_version": "v1.24",
    "source": {
      "path": "/sys/kernel/btf/vmlinux",
      "format": "btf",
      "file_bytes": "6334868",
      "device": "74",
      "inode": "643",
      "relationship_to_running_kernel": "Standard running-kernel BTF sysfs source in the collector's mount namespace; not an independent build-ID verification."
    },
    "size_bytes": "616",
    "members": [
      {
        "declaration": "umode_t                    i_mode;",
        "offset": "0",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "short unsigned int         i_opflags;",
        "offset": "2",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "kuid_t                     i_uid;",
        "offset": "4",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "kgid_t                     i_gid;",
        "offset": "8",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               i_flags;",
        "offset": "12",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct posix_acl *         i_acl;",
        "offset": "16",
        "size_bytes": "8",
        "referenced_type": "posix_acl"
      },
      {
        "declaration": "struct posix_acl *         i_default_acl;",
        "offset": "24",
        "size_bytes": "8",
        "referenced_type": "posix_acl"
      },
      {
        "declaration": "const struct inode_operations  * i_op;",
        "offset": "32",
        "size_bytes": "8",
        "referenced_type": "inode_operations"
      },
      {
        "declaration": "struct super_block *       i_sb;",
        "offset": "40",
        "size_bytes": "8",
        "referenced_type": "super_block"
      },
      {
        "declaration": "struct address_space *     i_mapping;",
        "offset": "48",
        "size_bytes": "8",
        "referenced_type": "address_space"
      },
      {
        "declaration": "void *                     i_security;",
        "offset": "56",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          i_ino;",
        "offset": "64",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "const unsigned int i_nlink;",
        "offset": "72",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int       __i_nlink;",
        "offset": "72",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "72",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "dev_t                      i_rdev;",
        "offset": "76",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "loff_t                     i_size;",
        "offset": "80",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "time64_t                   i_atime_sec;",
        "offset": "88",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "time64_t                   i_mtime_sec;",
        "offset": "96",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "time64_t                   i_ctime_sec;",
        "offset": "104",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "u32                        i_atime_nsec;",
        "offset": "112",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u32                        i_mtime_nsec;",
        "offset": "116",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u32                        i_ctime_nsec;",
        "offset": "120",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u32                        i_generation;",
        "offset": "124",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "spinlock_t                 i_lock;",
        "offset": "128",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "short unsigned int         i_bytes;",
        "offset": "132",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "u8                         i_blkbits;",
        "offset": "134",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "enum rw_hint               i_write_hint;",
        "offset": "135",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "blkcnt_t                   i_blocks;",
        "offset": "136",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "u32                        i_state;",
        "offset": "144",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct rw_semaphore        i_rwsem;",
        "offset": "152",
        "size_bytes": "40",
        "referenced_type": "rw_semaphore"
      },
      {
        "declaration": "long unsigned int          dirtied_when;",
        "offset": "192",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          dirtied_time_when;",
        "offset": "200",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct hlist_node          i_hash;",
        "offset": "208",
        "size_bytes": "16",
        "referenced_type": "hlist_node"
      },
      {
        "declaration": "struct list_head           i_io_list;",
        "offset": "224",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct bdi_writeback *     i_wb;",
        "offset": "240",
        "size_bytes": "8",
        "referenced_type": "bdi_writeback"
      },
      {
        "declaration": "int                        i_wb_frn_winner;",
        "offset": "248",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u16                        i_wb_frn_avg_time;",
        "offset": "252",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "u16                        i_wb_frn_history;",
        "offset": "254",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "struct list_head           i_lru;",
        "offset": "256",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct list_head           i_sb_list;",
        "offset": "272",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct list_head           i_wb_list;",
        "offset": "288",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct hlist_head  i_dentry;",
        "offset": "304",
        "size_bytes": "8",
        "referenced_type": "hlist_head"
      },
      {
        "declaration": "struct callback_head i_rcu;",
        "offset": "304",
        "size_bytes": "16",
        "referenced_type": "callback_head"
      },
      {
        "declaration": "};",
        "offset": "304",
        "size_bytes": "16",
        "referenced_type": null
      },
      {
        "declaration": "atomic64_t                 i_version;",
        "offset": "320",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "atomic64_t                 i_sequence;",
        "offset": "328",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "atomic_t                   i_count;",
        "offset": "336",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "atomic_t                   i_dio_count;",
        "offset": "340",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "atomic_t                   i_writecount;",
        "offset": "344",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "atomic_t                   i_readcount;",
        "offset": "348",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "const struct file_operations  * i_fop;",
        "offset": "352",
        "size_bytes": "8",
        "referenced_type": "file_operations"
      },
      {
        "declaration": "void               (*free_inode)(struct inode *);",
        "offset": "352",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "352",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct file_lock_context * i_flctx;",
        "offset": "360",
        "size_bytes": "8",
        "referenced_type": "file_lock_context"
      },
      {
        "declaration": "struct address_space       i_data;",
        "offset": "368",
        "size_bytes": "192",
        "referenced_type": "address_space"
      },
      {
        "declaration": "struct list_head           i_devices;",
        "offset": "560",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct pipe_inode_info * i_pipe;",
        "offset": "576",
        "size_bytes": "8",
        "referenced_type": "pipe_inode_info"
      },
      {
        "declaration": "struct cdev *      i_cdev;",
        "offset": "576",
        "size_bytes": "8",
        "referenced_type": "cdev"
      },
      {
        "declaration": "char *             i_link;",
        "offset": "576",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int       i_dir_seq;",
        "offset": "576",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "576",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "__u32                      i_fsnotify_mask;",
        "offset": "584",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct fsnotify_mark_connector * i_fsnotify_marks;",
        "offset": "592",
        "size_bytes": "8",
        "referenced_type": "fsnotify_mark_connector"
      },
      {
        "declaration": "struct fscrypt_inode_info * i_crypt_info;",
        "offset": "600",
        "size_bytes": "8",
        "referenced_type": "fscrypt_inode_info"
      },
      {
        "declaration": "void *                     i_private;",
        "offset": "608",
        "size_bytes": "8",
        "referenced_type": null
      }
    ],
    "command": {
      "program": "/usr/bin/pahole",
      "args": [
        "--jobs=1",
        "-F",
        "btf",
        "-C",
        "inode",
        "/sys/kernel/btf/vmlinux"
      ],
      "stdout": "struct inode {\n\tumode_t                    i_mode;               /*     0     2 */\n\tshort unsigned int         i_opflags;            /*     2     2 */\n\tkuid_t                     i_uid;                /*     4     4 */\n\tkgid_t                     i_gid;                /*     8     4 */\n\tunsigned int               i_flags;              /*    12     4 */\n\tstruct posix_acl *         i_acl;                /*    16     8 */\n\tstruct posix_acl *         i_default_acl;        /*    24     8 */\n\tconst struct inode_operations  * i_op;           /*    32     8 */\n\tstruct super_block *       i_sb;                 /*    40     8 */\n\tstruct address_space *     i_mapping;            /*    48     8 */\n\tvoid *                     i_security;           /*    56     8 */\n\t/* --- cacheline 1 boundary (64 bytes) --- */\n\tlong unsigned int          i_ino;                /*    64     8 */\n\tunion {\n\t\tconst unsigned int i_nlink;              /*    72     4 */\n\t\tunsigned int       __i_nlink;            /*    72     4 */\n\t};                                               /*    72     4 */\n\tdev_t                      i_rdev;               /*    76     4 */\n\tloff_t                     i_size;               /*    80     8 */\n\ttime64_t                   i_atime_sec;          /*    88     8 */\n\ttime64_t                   i_mtime_sec;          /*    96     8 */\n\ttime64_t                   i_ctime_sec;          /*   104     8 */\n\tu32                        i_atime_nsec;         /*   112     4 */\n\tu32                        i_mtime_nsec;         /*   116     4 */\n\tu32                        i_ctime_nsec;         /*   120     4 */\n\tu32                        i_generation;         /*   124     4 */\n\t/* --- cacheline 2 boundary (128 bytes) --- */\n\tspinlock_t                 i_lock;               /*   128     4 */\n\tshort unsigned int         i_bytes;              /*   132     2 */\n\tu8                         i_blkbits;            /*   134     1 */\n\tenum rw_hint               i_write_hint;         /*   135     1 */\n\tblkcnt_t                   i_blocks;             /*   136     8 */\n\tu32                        i_state;              /*   144     4 */\n\n\t/* XXX 4 bytes hole, try to pack */\n\n\tstruct rw_semaphore        i_rwsem;              /*   152    40 */\n\t/* --- cacheline 3 boundary (192 bytes) --- */\n\tlong unsigned int          dirtied_when;         /*   192     8 */\n\tlong unsigned int          dirtied_time_when;    /*   200     8 */\n\tstruct hlist_node          i_hash;               /*   208    16 */\n\tstruct list_head           i_io_list;            /*   224    16 */\n\tstruct bdi_writeback *     i_wb;                 /*   240     8 */\n\tint                        i_wb_frn_winner;      /*   248     4 */\n\tu16                        i_wb_frn_avg_time;    /*   252     2 */\n\tu16                        i_wb_frn_history;     /*   254     2 */\n\t/* --- cacheline 4 boundary (256 bytes) --- */\n\tstruct list_head           i_lru;                /*   256    16 */\n\tstruct list_head           i_sb_list;            /*   272    16 */\n\tstruct list_head           i_wb_list;            /*   288    16 */\n\tunion {\n\t\tstruct hlist_head  i_dentry;             /*   304     8 */\n\t\tstruct callback_head i_rcu;              /*   304    16 */\n\t};                                               /*   304    16 */\n\t/* --- cacheline 5 boundary (320 bytes) --- */\n\tatomic64_t                 i_version;            /*   320     8 */\n\tatomic64_t                 i_sequence;           /*   328     8 */\n\tatomic_t                   i_count;              /*   336     4 */\n\tatomic_t                   i_dio_count;          /*   340     4 */\n\tatomic_t                   i_writecount;         /*   344     4 */\n\tatomic_t                   i_readcount;          /*   348     4 */\n\tunion {\n\t\tconst struct file_operations  * i_fop;   /*   352     8 */\n\t\tvoid               (*free_inode)(struct inode *); /*   352     8 */\n\t};                                               /*   352     8 */\n\tstruct file_lock_context * i_flctx;              /*   360     8 */\n\tstruct address_space       i_data;               /*   368   192 */\n\t/* --- cacheline 8 boundary (512 bytes) was 48 bytes ago --- */\n\tstruct list_head           i_devices;            /*   560    16 */\n\t/* --- cacheline 9 boundary (576 bytes) --- */\n\tunion {\n\t\tstruct pipe_inode_info * i_pipe;         /*   576     8 */\n\t\tstruct cdev *      i_cdev;               /*   576     8 */\n\t\tchar *             i_link;               /*   576     8 */\n\t\tunsigned int       i_dir_seq;            /*   576     4 */\n\t};                                               /*   576     8 */\n\t__u32                      i_fsnotify_mask;      /*   584     4 */\n\n\t/* XXX 4 bytes hole, try to pack */\n\n\tstruct fsnotify_mark_connector * i_fsnotify_marks; /*   592     8 */\n\tstruct fscrypt_inode_info * i_crypt_info;        /*   600     8 */\n\tvoid *                     i_private;            /*   608     8 */\n\n\t/* size: 616, cachelines: 10, members: 56 */\n\t/* sum members: 608, holes: 2, sum holes: 8 */\n\t/* last cacheline: 40 bytes */\n};\n",
      "stderr": "BTF: idx: 70906, Unknown kind 17\nBTF: idx: 70909, Unknown kind 17\nBTF: idx: 70937, Unknown kind 17\nBTF: idx: 70940, Unknown kind 17\nBTF: idx: 70943, Unknown kind 17\nBTF: idx: 70952, Unknown kind 17\nBTF: idx: 70964, Unknown kind 17\nBTF: idx: 71005, Unknown kind 17\nBTF: idx: 71040, Unknown kind 17\nBTF: idx: 71043, Unknown kind 17\nBTF: idx: 71046, Unknown kind 17\nBTF: idx: 71049, Unknown kind 17\nBTF: idx: 71052, Unknown kind 17\nBTF: idx: 71055, Unknown kind 17\nBTF: idx: 71058, Unknown kind 17\nBTF: idx: 71061, Unknown kind 17\nBTF: idx: 71064, Unknown kind 17\nBTF: idx: 71067, Unknown kind 17\nBTF: idx: 71069, Unknown kind 17\nBTF: idx: 71071, Unknown kind 17\nBTF: idx: 71073, Unknown kind 17\nBTF: idx: 71075, Unknown kind 17\nBTF: idx: 71077, Unknown kind 17\nBTF: idx: 71080, Unknown kind 17\nBTF: idx: 71082, Unknown kind 17\nBTF: idx: 71086, Unknown kind 17\nBTF: idx: 71088, Unknown kind 17\nBTF: idx: 71090, Unknown kind 17\nBTF: idx: 71093, Unknown kind 17\nBTF: idx: 71095, Unknown kind 17\nBTF: idx: 71098, Unknown kind 17\nBTF: idx: 71100, Unknown kind 17\nBTF: idx: 71102, Unknown kind 17\nBTF: idx: 71107, Unknown kind 17\nBTF: idx: 71110, Unknown kind 17\nBTF: idx: 71113, Unknown kind 17\nBTF: idx: 71118, Unknown kind 17\nBTF: idx: 71120, Unknown kind 17\nBTF: idx: 71150, Unknown kind 17\nBTF: idx: 71153, Unknown kind 17\nBTF: idx: 71156, Unknown kind 17\nBTF: idx: 71159, Unknown kind 17\nBTF: idx: 71162, Unknown kind 17\nBTF: idx: 71165, Unknown kind 17\nBTF: idx: 71168, Unknown kind 17\nBTF: idx: 71219, Unknown kind 17\nBTF: idx: 71224, Unknown kind 17\nBTF: idx: 71231, Unknown kind 17\nBTF: idx: 71236, Unknown kind 17\nBTF: idx: 71241, Unknown kind 17\nBTF: idx: 71243, Unknown kind 17\nBTF: idx: 71251, Unknown kind 17\nBTF: idx: 71254, Unknown kind 17\nBTF: idx: 71256, Unknown kind 17\nBTF: idx: 71290, Unknown kind 17\nBTF: idx: 71361, Unknown kind 17\nBTF: idx: 71365, Unknown kind 17\nBTF: idx: 71426, Unknown kind 17\nBTF: idx: 71479, Unknown kind 17\nBTF: idx: 71482, Unknown kind 17\nBTF: idx: 71485, Unknown kind 17\nBTF: idx: 71504, Unknown kind 17\nBTF: idx: 71507, Unknown kind 17\nBTF: idx: 71510, Unknown kind 17\nBTF: idx: 71513, Unknown kind 17\nBTF: idx: 71516, Unknown kind 17\nBTF: idx: 71519, Unknown kind 17\nBTF: idx: 71567, Unknown kind 17\nBTF: idx: 71570, Unknown kind 17\nBTF: idx: 71573, Unknown kind 17\nBTF: idx: 71586, Unknown kind 17\nBTF: idx: 71591, Unknown kind 17\nBTF: idx: 71594, Unknown kind 17\nBTF: idx: 71600, Unknown kind 17\nBTF: idx: 71603, Unknown kind 17\nBTF: idx: 71606, Unknown kind 17\nBTF: idx: 71692, Unknown kind 17\nBTF: idx: 71696, Unknown kind 17\nBTF: idx: 71701, Unknown kind 17\nBTF: idx: 71762, Unknown kind 17\nBTF: idx: 71764, Unknown kind 17\nBTF: idx: 71767, Unknown kind 17\nBTF: idx: 71769, Unknown kind 17\nBTF: idx: 71789, Unknown kind 17\nBTF: idx: 71792, Unknown kind 17\nBTF: idx: 72348, Unknown kind 17\nBTF: idx: 72391, Unknown kind 17\nBTF: idx: 72394, Unknown kind 17\nBTF: idx: 72397, Unknown kind 17\nBTF: idx: 72449, Unknown kind 17\nBTF: idx: 72464, Unknown kind 17\nBTF: idx: 72495, Unknown kind 17\nBTF: idx: 72507, Unknown kind 17\nBTF: idx: 72509, Unknown kind 17\nBTF: idx: 72531, Unknown kind 17\nBTF: idx: 72533, Unknown kind 17\nBTF: idx: 72681, Unknown kind 17\nBTF: idx: 72694, Unknown kind 17\nBTF: idx: 72697, Unknown kind 17\nBTF: idx: 72700, Unknown kind 17\nBTF: idx: 72702, Unknown kind 17\nBTF: idx: 72704, Unknown kind 17\nBTF: idx: 72707, Unknown kind 17\nBTF: idx: 72716, Unknown kind 17\nBTF: idx: 72773, Unknown kind 17\nBTF: idx: 72775, Unknown kind 17\nBTF: idx: 72790, Unknown kind 17\nBTF: idx: 72866, Unknown kind 17\nBTF: idx: 72869, Unknown kind 17\nBTF: idx: 72879, Unknown kind 17\nBTF: idx: 72907, Unknown kind 17\nBTF: idx: 72941, Unknown kind 17\nBTF: idx: 72952, Unknown kind 17\nBTF: idx: 73037, Unknown kind 17\nBTF: idx: 73040, Unknown kind 17\nBTF: idx: 73043, Unknown kind 17\nBTF: idx: 73047, Unknown kind 17\nBTF: idx: 73061, Unknown kind 17\nBTF: idx: 73117, Unknown kind 17\nBTF: idx: 73232, Unknown kind 17\nBTF: idx: 73235, Unknown kind 17\nBTF: idx: 73238, Unknown kind 17\nBTF: idx: 73252, Unknown kind 17\nBTF: idx: 73255, Unknown kind 17\nBTF: idx: 73264, Unknown kind 17\nBTF: idx: 73278, Unknown kind 17\nBTF: idx: 73281, Unknown kind 17\nBTF: idx: 73284, Unknown kind 17\nBTF: idx: 73297, Unknown kind 17\nBTF: idx: 77114, Unknown kind 17\nBTF: idx: 77121, Unknown kind 17\nBTF: idx: 81080, Unknown kind 17\nBTF: idx: 81082, Unknown kind 17\nBTF: idx: 81085, Unknown kind 17\nBTF: idx: 81087, Unknown kind 17\nBTF: idx: 81089, Unknown kind 17\nBTF: idx: 81092, Unknown kind 17\nBTF: idx: 130656, Unknown kind 17\nBTF: idx: 130917, Unknown kind 17\nBTF: idx: 130919, Unknown kind 17\nBTF: idx: 130921, Unknown kind 17\nBTF: idx: 130990, Unknown kind 17\n",
      "exit_code": 0,
      "timed_out": false,
      "output_truncated": false,
      "successful": true
    },
    "warnings": [
      "pahole emitted diagnostics: treat this report as partial and inspect stderr. Unsupported BTF kinds may require a newer pahole/libbpf; missing types or annotations are not proof of kernel absence."
    ],
    "limitations": [
      "Type metadata only: no live object values, kernel addresses, memory reads, pointer dereferencing or selected-PID task_struct lookup.",
      "Offsets vary with kernel build, configuration, compiler, architecture and layout randomization; they are not a stable ABI.",
      "Member annotations are preserved as printed by pahole. Nested types, unions and bitfields can overlap; do not sum member sizes. Unparsed lines remain in the full layout.",
      "Cacheline counts and boundaries in pahole output use the tool's rendering assumptions, not measured hardware cache topology.",
      "Source metadata is checked before/after, not an atomic content snapshot. One inspection at a time; each layout command is bounded to 5s, 1 MiB stdout and 32 KiB stderr; sources to 512 MiB."
    ]
  },
  "dentry": {
    "schema_version": 1,
    "type_name": "dentry",
    "captured_unix_ms": "1798034597927",
    "collector_kernel_release": "6.12.76-linuxkit",
    "collector_architecture": "aarch64",
    "tool_version": "v1.24",
    "source": {
      "path": "/sys/kernel/btf/vmlinux",
      "format": "btf",
      "file_bytes": "6334868",
      "device": "74",
      "inode": "643",
      "relationship_to_running_kernel": "Standard running-kernel BTF sysfs source in the collector's mount namespace; not an independent build-ID verification."
    },
    "size_bytes": "192",
    "members": [
      {
        "declaration": "unsigned int               d_flags;",
        "offset": "0",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "seqcount_spinlock_t        d_seq;",
        "offset": "4",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct hlist_bl_node       d_hash;",
        "offset": "8",
        "size_bytes": "16",
        "referenced_type": "hlist_bl_node"
      },
      {
        "declaration": "struct dentry *            d_parent;",
        "offset": "24",
        "size_bytes": "8",
        "referenced_type": "dentry"
      },
      {
        "declaration": "struct qstr                d_name;",
        "offset": "32",
        "size_bytes": "16",
        "referenced_type": "qstr"
      },
      {
        "declaration": "struct inode *             d_inode;",
        "offset": "48",
        "size_bytes": "8",
        "referenced_type": "inode"
      },
      {
        "declaration": "unsigned char              d_iname[40];",
        "offset": "56",
        "size_bytes": "40",
        "referenced_type": null
      },
      {
        "declaration": "const struct dentry_operations  * d_op;",
        "offset": "96",
        "size_bytes": "8",
        "referenced_type": "dentry_operations"
      },
      {
        "declaration": "struct super_block *       d_sb;",
        "offset": "104",
        "size_bytes": "8",
        "referenced_type": "super_block"
      },
      {
        "declaration": "long unsigned int          d_time;",
        "offset": "112",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "void *                     d_fsdata;",
        "offset": "120",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct lockref             d_lockref;",
        "offset": "128",
        "size_bytes": "8",
        "referenced_type": "lockref"
      },
      {
        "declaration": "struct list_head   d_lru;",
        "offset": "136",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "wait_queue_head_t * d_wait;",
        "offset": "136",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "136",
        "size_bytes": "16",
        "referenced_type": null
      },
      {
        "declaration": "struct hlist_node          d_sib;",
        "offset": "152",
        "size_bytes": "16",
        "referenced_type": "hlist_node"
      },
      {
        "declaration": "struct hlist_head          d_children;",
        "offset": "168",
        "size_bytes": "8",
        "referenced_type": "hlist_head"
      },
      {
        "declaration": "struct hlist_node  d_alias;",
        "offset": "176",
        "size_bytes": "16",
        "referenced_type": "hlist_node"
      },
      {
        "declaration": "struct hlist_bl_node d_in_lookup_hash;",
        "offset": "176",
        "size_bytes": "16",
        "referenced_type": "hlist_bl_node"
      },
      {
        "declaration": "struct callback_head d_rcu;",
        "offset": "176",
        "size_bytes": "16",
        "referenced_type": "callback_head"
      },
      {
        "declaration": "} d_u;",
        "offset": "176",
        "size_bytes": "16",
        "referenced_type": null
      }
    ],
    "command": {
      "program": "/usr/bin/pahole",
      "args": [
        "--jobs=1",
        "-F",
        "btf",
        "-C",
        "dentry",
        "/sys/kernel/btf/vmlinux"
      ],
      "stdout": "struct dentry {\n\tunsigned int               d_flags;              /*     0     4 */\n\tseqcount_spinlock_t        d_seq;                /*     4     4 */\n\tstruct hlist_bl_node       d_hash;               /*     8    16 */\n\tstruct dentry *            d_parent;             /*    24     8 */\n\tstruct qstr                d_name;               /*    32    16 */\n\tstruct inode *             d_inode;              /*    48     8 */\n\tunsigned char              d_iname[40];          /*    56    40 */\n\t/* --- cacheline 1 boundary (64 bytes) was 32 bytes ago --- */\n\tconst struct dentry_operations  * d_op;          /*    96     8 */\n\tstruct super_block *       d_sb;                 /*   104     8 */\n\tlong unsigned int          d_time;               /*   112     8 */\n\tvoid *                     d_fsdata;             /*   120     8 */\n\t/* --- cacheline 2 boundary (128 bytes) --- */\n\tstruct lockref             d_lockref;            /*   128     8 */\n\tunion {\n\t\tstruct list_head   d_lru;                /*   136    16 */\n\t\twait_queue_head_t * d_wait;              /*   136     8 */\n\t};                                               /*   136    16 */\n\tstruct hlist_node          d_sib;                /*   152    16 */\n\tstruct hlist_head          d_children;           /*   168     8 */\n\tunion {\n\t\tstruct hlist_node  d_alias;              /*   176    16 */\n\t\tstruct hlist_bl_node d_in_lookup_hash;   /*   176    16 */\n\t\tstruct callback_head d_rcu;              /*   176    16 */\n\t} d_u;                                           /*   176    16 */\n\n\t/* size: 192, cachelines: 3, members: 16 */\n};\n",
      "stderr": "BTF: idx: 70906, Unknown kind 17\nBTF: idx: 70909, Unknown kind 17\nBTF: idx: 70937, Unknown kind 17\nBTF: idx: 70940, Unknown kind 17\nBTF: idx: 70943, Unknown kind 17\nBTF: idx: 70952, Unknown kind 17\nBTF: idx: 70964, Unknown kind 17\nBTF: idx: 71005, Unknown kind 17\nBTF: idx: 71040, Unknown kind 17\nBTF: idx: 71043, Unknown kind 17\nBTF: idx: 71046, Unknown kind 17\nBTF: idx: 71049, Unknown kind 17\nBTF: idx: 71052, Unknown kind 17\nBTF: idx: 71055, Unknown kind 17\nBTF: idx: 71058, Unknown kind 17\nBTF: idx: 71061, Unknown kind 17\nBTF: idx: 71064, Unknown kind 17\nBTF: idx: 71067, Unknown kind 17\nBTF: idx: 71069, Unknown kind 17\nBTF: idx: 71071, Unknown kind 17\nBTF: idx: 71073, Unknown kind 17\nBTF: idx: 71075, Unknown kind 17\nBTF: idx: 71077, Unknown kind 17\nBTF: idx: 71080, Unknown kind 17\nBTF: idx: 71082, Unknown kind 17\nBTF: idx: 71086, Unknown kind 17\nBTF: idx: 71088, Unknown kind 17\nBTF: idx: 71090, Unknown kind 17\nBTF: idx: 71093, Unknown kind 17\nBTF: idx: 71095, Unknown kind 17\nBTF: idx: 71098, Unknown kind 17\nBTF: idx: 71100, Unknown kind 17\nBTF: idx: 71102, Unknown kind 17\nBTF: idx: 71107, Unknown kind 17\nBTF: idx: 71110, Unknown kind 17\nBTF: idx: 71113, Unknown kind 17\nBTF: idx: 71118, Unknown kind 17\nBTF: idx: 71120, Unknown kind 17\nBTF: idx: 71150, Unknown kind 17\nBTF: idx: 71153, Unknown kind 17\nBTF: idx: 71156, Unknown kind 17\nBTF: idx: 71159, Unknown kind 17\nBTF: idx: 71162, Unknown kind 17\nBTF: idx: 71165, Unknown kind 17\nBTF: idx: 71168, Unknown kind 17\nBTF: idx: 71219, Unknown kind 17\nBTF: idx: 71224, Unknown kind 17\nBTF: idx: 71231, Unknown kind 17\nBTF: idx: 71236, Unknown kind 17\nBTF: idx: 71241, Unknown kind 17\nBTF: idx: 71243, Unknown kind 17\nBTF: idx: 71251, Unknown kind 17\nBTF: idx: 71254, Unknown kind 17\nBTF: idx: 71256, Unknown kind 17\nBTF: idx: 71290, Unknown kind 17\nBTF: idx: 71361, Unknown kind 17\nBTF: idx: 71365, Unknown kind 17\nBTF: idx: 71426, Unknown kind 17\nBTF: idx: 71479, Unknown kind 17\nBTF: idx: 71482, Unknown kind 17\nBTF: idx: 71485, Unknown kind 17\nBTF: idx: 71504, Unknown kind 17\nBTF: idx: 71507, Unknown kind 17\nBTF: idx: 71510, Unknown kind 17\nBTF: idx: 71513, Unknown kind 17\nBTF: idx: 71516, Unknown kind 17\nBTF: idx: 71519, Unknown kind 17\nBTF: idx: 71567, Unknown kind 17\nBTF: idx: 71570, Unknown kind 17\nBTF: idx: 71573, Unknown kind 17\nBTF: idx: 71586, Unknown kind 17\nBTF: idx: 71591, Unknown kind 17\nBTF: idx: 71594, Unknown kind 17\nBTF: idx: 71600, Unknown kind 17\nBTF: idx: 71603, Unknown kind 17\nBTF: idx: 71606, Unknown kind 17\nBTF: idx: 71692, Unknown kind 17\nBTF: idx: 71696, Unknown kind 17\nBTF: idx: 71701, Unknown kind 17\nBTF: idx: 71762, Unknown kind 17\nBTF: idx: 71764, Unknown kind 17\nBTF: idx: 71767, Unknown kind 17\nBTF: idx: 71769, Unknown kind 17\nBTF: idx: 71789, Unknown kind 17\nBTF: idx: 71792, Unknown kind 17\nBTF: idx: 72348, Unknown kind 17\nBTF: idx: 72391, Unknown kind 17\nBTF: idx: 72394, Unknown kind 17\nBTF: idx: 72397, Unknown kind 17\nBTF: idx: 72449, Unknown kind 17\nBTF: idx: 72464, Unknown kind 17\nBTF: idx: 72495, Unknown kind 17\nBTF: idx: 72507, Unknown kind 17\nBTF: idx: 72509, Unknown kind 17\nBTF: idx: 72531, Unknown kind 17\nBTF: idx: 72533, Unknown kind 17\nBTF: idx: 72681, Unknown kind 17\nBTF: idx: 72694, Unknown kind 17\nBTF: idx: 72697, Unknown kind 17\nBTF: idx: 72700, Unknown kind 17\nBTF: idx: 72702, Unknown kind 17\nBTF: idx: 72704, Unknown kind 17\nBTF: idx: 72707, Unknown kind 17\nBTF: idx: 72716, Unknown kind 17\nBTF: idx: 72773, Unknown kind 17\nBTF: idx: 72775, Unknown kind 17\nBTF: idx: 72790, Unknown kind 17\nBTF: idx: 72866, Unknown kind 17\nBTF: idx: 72869, Unknown kind 17\nBTF: idx: 72879, Unknown kind 17\nBTF: idx: 72907, Unknown kind 17\nBTF: idx: 72941, Unknown kind 17\nBTF: idx: 72952, Unknown kind 17\nBTF: idx: 73037, Unknown kind 17\nBTF: idx: 73040, Unknown kind 17\nBTF: idx: 73043, Unknown kind 17\nBTF: idx: 73047, Unknown kind 17\nBTF: idx: 73061, Unknown kind 17\nBTF: idx: 73117, Unknown kind 17\nBTF: idx: 73232, Unknown kind 17\nBTF: idx: 73235, Unknown kind 17\nBTF: idx: 73238, Unknown kind 17\nBTF: idx: 73252, Unknown kind 17\nBTF: idx: 73255, Unknown kind 17\nBTF: idx: 73264, Unknown kind 17\nBTF: idx: 73278, Unknown kind 17\nBTF: idx: 73281, Unknown kind 17\nBTF: idx: 73284, Unknown kind 17\nBTF: idx: 73297, Unknown kind 17\nBTF: idx: 77114, Unknown kind 17\nBTF: idx: 77121, Unknown kind 17\nBTF: idx: 81080, Unknown kind 17\nBTF: idx: 81082, Unknown kind 17\nBTF: idx: 81085, Unknown kind 17\nBTF: idx: 81087, Unknown kind 17\nBTF: idx: 81089, Unknown kind 17\nBTF: idx: 81092, Unknown kind 17\nBTF: idx: 130656, Unknown kind 17\nBTF: idx: 130917, Unknown kind 17\nBTF: idx: 130919, Unknown kind 17\nBTF: idx: 130921, Unknown kind 17\nBTF: idx: 130990, Unknown kind 17\n",
      "exit_code": 0,
      "timed_out": false,
      "output_truncated": false,
      "successful": true
    },
    "warnings": [
      "pahole emitted diagnostics: treat this report as partial and inspect stderr. Unsupported BTF kinds may require a newer pahole/libbpf; missing types or annotations are not proof of kernel absence."
    ],
    "limitations": [
      "Type metadata only: no live object values, kernel addresses, memory reads, pointer dereferencing or selected-PID task_struct lookup.",
      "Offsets vary with kernel build, configuration, compiler, architecture and layout randomization; they are not a stable ABI.",
      "Member annotations are preserved as printed by pahole. Nested types, unions and bitfields can overlap; do not sum member sizes. Unparsed lines remain in the full layout.",
      "Cacheline counts and boundaries in pahole output use the tool's rendering assumptions, not measured hardware cache topology.",
      "Source metadata is checked before/after, not an atomic content snapshot. One inspection at a time; each layout command is bounded to 5s, 1 MiB stdout and 32 KiB stderr; sources to 512 MiB."
    ]
  },
  "socket": {
    "schema_version": 1,
    "type_name": "socket",
    "captured_unix_ms": "1798034597970",
    "collector_kernel_release": "6.12.76-linuxkit",
    "collector_architecture": "aarch64",
    "tool_version": "v1.24",
    "source": {
      "path": "/sys/kernel/btf/vmlinux",
      "format": "btf",
      "file_bytes": "6334868",
      "device": "74",
      "inode": "643",
      "relationship_to_running_kernel": "Standard running-kernel BTF sysfs source in the collector's mount namespace; not an independent build-ID verification."
    },
    "size_bytes": "128",
    "members": [
      {
        "declaration": "socket_state               state;",
        "offset": "0",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "short int                  type;",
        "offset": "4",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          flags;",
        "offset": "8",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct file *              file;",
        "offset": "16",
        "size_bytes": "8",
        "referenced_type": "file"
      },
      {
        "declaration": "struct sock *              sk;",
        "offset": "24",
        "size_bytes": "8",
        "referenced_type": "sock"
      },
      {
        "declaration": "const struct proto_ops  *  ops;",
        "offset": "32",
        "size_bytes": "8",
        "referenced_type": "proto_ops"
      },
      {
        "declaration": "struct socket_wq           wq __attribute__((__aligned__(64)));",
        "offset": "64",
        "size_bytes": "64",
        "referenced_type": "socket_wq"
      }
    ],
    "command": {
      "program": "/usr/bin/pahole",
      "args": [
        "--jobs=1",
        "-F",
        "btf",
        "-C",
        "socket",
        "/sys/kernel/btf/vmlinux"
      ],
      "stdout": "struct socket {\n\tsocket_state               state;                /*     0     4 */\n\tshort int                  type;                 /*     4     2 */\n\n\t/* XXX 2 bytes hole, try to pack */\n\n\tlong unsigned int          flags;                /*     8     8 */\n\tstruct file *              file;                 /*    16     8 */\n\tstruct sock *              sk;                   /*    24     8 */\n\tconst struct proto_ops  *  ops;                  /*    32     8 */\n\n\t/* XXX 24 bytes hole, try to pack */\n\n\t/* --- cacheline 1 boundary (64 bytes) --- */\n\tstruct socket_wq           wq __attribute__((__aligned__(64))); /*    64    64 */\n\n\t/* XXX last struct has 8 bytes of padding */\n\n\t/* size: 128, cachelines: 2, members: 7 */\n\t/* sum members: 102, holes: 2, sum holes: 26 */\n\t/* paddings: 1, sum paddings: 8 */\n\t/* forced alignments: 1, forced holes: 1, sum forced holes: 24 */\n};\n",
      "stderr": "BTF: idx: 70906, Unknown kind 17\nBTF: idx: 70909, Unknown kind 17\nBTF: idx: 70937, Unknown kind 17\nBTF: idx: 70940, Unknown kind 17\nBTF: idx: 70943, Unknown kind 17\nBTF: idx: 70952, Unknown kind 17\nBTF: idx: 70964, Unknown kind 17\nBTF: idx: 71005, Unknown kind 17\nBTF: idx: 71040, Unknown kind 17\nBTF: idx: 71043, Unknown kind 17\nBTF: idx: 71046, Unknown kind 17\nBTF: idx: 71049, Unknown kind 17\nBTF: idx: 71052, Unknown kind 17\nBTF: idx: 71055, Unknown kind 17\nBTF: idx: 71058, Unknown kind 17\nBTF: idx: 71061, Unknown kind 17\nBTF: idx: 71064, Unknown kind 17\nBTF: idx: 71067, Unknown kind 17\nBTF: idx: 71069, Unknown kind 17\nBTF: idx: 71071, Unknown kind 17\nBTF: idx: 71073, Unknown kind 17\nBTF: idx: 71075, Unknown kind 17\nBTF: idx: 71077, Unknown kind 17\nBTF: idx: 71080, Unknown kind 17\nBTF: idx: 71082, Unknown kind 17\nBTF: idx: 71086, Unknown kind 17\nBTF: idx: 71088, Unknown kind 17\nBTF: idx: 71090, Unknown kind 17\nBTF: idx: 71093, Unknown kind 17\nBTF: idx: 71095, Unknown kind 17\nBTF: idx: 71098, Unknown kind 17\nBTF: idx: 71100, Unknown kind 17\nBTF: idx: 71102, Unknown kind 17\nBTF: idx: 71107, Unknown kind 17\nBTF: idx: 71110, Unknown kind 17\nBTF: idx: 71113, Unknown kind 17\nBTF: idx: 71118, Unknown kind 17\nBTF: idx: 71120, Unknown kind 17\nBTF: idx: 71150, Unknown kind 17\nBTF: idx: 71153, Unknown kind 17\nBTF: idx: 71156, Unknown kind 17\nBTF: idx: 71159, Unknown kind 17\nBTF: idx: 71162, Unknown kind 17\nBTF: idx: 71165, Unknown kind 17\nBTF: idx: 71168, Unknown kind 17\nBTF: idx: 71219, Unknown kind 17\nBTF: idx: 71224, Unknown kind 17\nBTF: idx: 71231, Unknown kind 17\nBTF: idx: 71236, Unknown kind 17\nBTF: idx: 71241, Unknown kind 17\nBTF: idx: 71243, Unknown kind 17\nBTF: idx: 71251, Unknown kind 17\nBTF: idx: 71254, Unknown kind 17\nBTF: idx: 71256, Unknown kind 17\nBTF: idx: 71290, Unknown kind 17\nBTF: idx: 71361, Unknown kind 17\nBTF: idx: 71365, Unknown kind 17\nBTF: idx: 71426, Unknown kind 17\nBTF: idx: 71479, Unknown kind 17\nBTF: idx: 71482, Unknown kind 17\nBTF: idx: 71485, Unknown kind 17\nBTF: idx: 71504, Unknown kind 17\nBTF: idx: 71507, Unknown kind 17\nBTF: idx: 71510, Unknown kind 17\nBTF: idx: 71513, Unknown kind 17\nBTF: idx: 71516, Unknown kind 17\nBTF: idx: 71519, Unknown kind 17\nBTF: idx: 71567, Unknown kind 17\nBTF: idx: 71570, Unknown kind 17\nBTF: idx: 71573, Unknown kind 17\nBTF: idx: 71586, Unknown kind 17\nBTF: idx: 71591, Unknown kind 17\nBTF: idx: 71594, Unknown kind 17\nBTF: idx: 71600, Unknown kind 17\nBTF: idx: 71603, Unknown kind 17\nBTF: idx: 71606, Unknown kind 17\nBTF: idx: 71692, Unknown kind 17\nBTF: idx: 71696, Unknown kind 17\nBTF: idx: 71701, Unknown kind 17\nBTF: idx: 71762, Unknown kind 17\nBTF: idx: 71764, Unknown kind 17\nBTF: idx: 71767, Unknown kind 17\nBTF: idx: 71769, Unknown kind 17\nBTF: idx: 71789, Unknown kind 17\nBTF: idx: 71792, Unknown kind 17\nBTF: idx: 72348, Unknown kind 17\nBTF: idx: 72391, Unknown kind 17\nBTF: idx: 72394, Unknown kind 17\nBTF: idx: 72397, Unknown kind 17\nBTF: idx: 72449, Unknown kind 17\nBTF: idx: 72464, Unknown kind 17\nBTF: idx: 72495, Unknown kind 17\nBTF: idx: 72507, Unknown kind 17\nBTF: idx: 72509, Unknown kind 17\nBTF: idx: 72531, Unknown kind 17\nBTF: idx: 72533, Unknown kind 17\nBTF: idx: 72681, Unknown kind 17\nBTF: idx: 72694, Unknown kind 17\nBTF: idx: 72697, Unknown kind 17\nBTF: idx: 72700, Unknown kind 17\nBTF: idx: 72702, Unknown kind 17\nBTF: idx: 72704, Unknown kind 17\nBTF: idx: 72707, Unknown kind 17\nBTF: idx: 72716, Unknown kind 17\nBTF: idx: 72773, Unknown kind 17\nBTF: idx: 72775, Unknown kind 17\nBTF: idx: 72790, Unknown kind 17\nBTF: idx: 72866, Unknown kind 17\nBTF: idx: 72869, Unknown kind 17\nBTF: idx: 72879, Unknown kind 17\nBTF: idx: 72907, Unknown kind 17\nBTF: idx: 72941, Unknown kind 17\nBTF: idx: 72952, Unknown kind 17\nBTF: idx: 73037, Unknown kind 17\nBTF: idx: 73040, Unknown kind 17\nBTF: idx: 73043, Unknown kind 17\nBTF: idx: 73047, Unknown kind 17\nBTF: idx: 73061, Unknown kind 17\nBTF: idx: 73117, Unknown kind 17\nBTF: idx: 73232, Unknown kind 17\nBTF: idx: 73235, Unknown kind 17\nBTF: idx: 73238, Unknown kind 17\nBTF: idx: 73252, Unknown kind 17\nBTF: idx: 73255, Unknown kind 17\nBTF: idx: 73264, Unknown kind 17\nBTF: idx: 73278, Unknown kind 17\nBTF: idx: 73281, Unknown kind 17\nBTF: idx: 73284, Unknown kind 17\nBTF: idx: 73297, Unknown kind 17\nBTF: idx: 77114, Unknown kind 17\nBTF: idx: 77121, Unknown kind 17\nBTF: idx: 81080, Unknown kind 17\nBTF: idx: 81082, Unknown kind 17\nBTF: idx: 81085, Unknown kind 17\nBTF: idx: 81087, Unknown kind 17\nBTF: idx: 81089, Unknown kind 17\nBTF: idx: 81092, Unknown kind 17\nBTF: idx: 130656, Unknown kind 17\nBTF: idx: 130917, Unknown kind 17\nBTF: idx: 130919, Unknown kind 17\nBTF: idx: 130921, Unknown kind 17\nBTF: idx: 130990, Unknown kind 17\n",
      "exit_code": 0,
      "timed_out": false,
      "output_truncated": false,
      "successful": true
    },
    "warnings": [
      "pahole emitted diagnostics: treat this report as partial and inspect stderr. Unsupported BTF kinds may require a newer pahole/libbpf; missing types or annotations are not proof of kernel absence."
    ],
    "limitations": [
      "Type metadata only: no live object values, kernel addresses, memory reads, pointer dereferencing or selected-PID task_struct lookup.",
      "Offsets vary with kernel build, configuration, compiler, architecture and layout randomization; they are not a stable ABI.",
      "Member annotations are preserved as printed by pahole. Nested types, unions and bitfields can overlap; do not sum member sizes. Unparsed lines remain in the full layout.",
      "Cacheline counts and boundaries in pahole output use the tool's rendering assumptions, not measured hardware cache topology.",
      "Source metadata is checked before/after, not an atomic content snapshot. One inspection at a time; each layout command is bounded to 5s, 1 MiB stdout and 32 KiB stderr; sources to 512 MiB."
    ]
  },
  "sock": {
    "schema_version": 1,
    "type_name": "sock",
    "captured_unix_ms": "1798034598005",
    "collector_kernel_release": "6.12.76-linuxkit",
    "collector_architecture": "aarch64",
    "tool_version": "v1.24",
    "source": {
      "path": "/sys/kernel/btf/vmlinux",
      "format": "btf",
      "file_bytes": "6334868",
      "device": "74",
      "inode": "643",
      "relationship_to_running_kernel": "Standard running-kernel BTF sysfs source in the collector's mount namespace; not an independent build-ID verification."
    },
    "size_bytes": "768",
    "members": [
      {
        "declaration": "struct sock_common         __sk_common;",
        "offset": "0",
        "size_bytes": "136",
        "referenced_type": "sock_common"
      },
      {
        "declaration": "__u8                       __cacheline_group_begin__sock_write_rx[0];",
        "offset": "136",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "atomic_t                   sk_drops;",
        "offset": "136",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__s32                      sk_peek_off;",
        "offset": "140",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct sk_buff_head        sk_error_queue;",
        "offset": "144",
        "size_bytes": "24",
        "referenced_type": "sk_buff_head"
      },
      {
        "declaration": "struct sk_buff_head        sk_receive_queue;",
        "offset": "168",
        "size_bytes": "24",
        "referenced_type": "sk_buff_head"
      },
      {
        "declaration": "atomic_t           rmem_alloc;",
        "offset": "192",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                len;",
        "offset": "196",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct sk_buff *   head;",
        "offset": "200",
        "size_bytes": "8",
        "referenced_type": "sk_buff"
      },
      {
        "declaration": "struct sk_buff *   tail;",
        "offset": "208",
        "size_bytes": "8",
        "referenced_type": "sk_buff"
      },
      {
        "declaration": "} sk_backlog;",
        "offset": "192",
        "size_bytes": "24",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       __cacheline_group_end__sock_write_rx[0];",
        "offset": "216",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       __cacheline_group_begin__sock_read_rx[0];",
        "offset": "216",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "struct dst_entry *         sk_rx_dst;",
        "offset": "216",
        "size_bytes": "8",
        "referenced_type": "dst_entry"
      },
      {
        "declaration": "int                        sk_rx_dst_ifindex;",
        "offset": "224",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u32                        sk_rx_dst_cookie;",
        "offset": "228",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               sk_ll_usec;",
        "offset": "232",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               sk_napi_id;",
        "offset": "236",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u16                        sk_busy_poll_budget;",
        "offset": "240",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "u8                         sk_prefer_busy_poll;",
        "offset": "242",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "u8                         sk_userlocks;",
        "offset": "243",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "int                        sk_rcvbuf;",
        "offset": "244",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct sk_filter *         sk_filter;",
        "offset": "248",
        "size_bytes": "8",
        "referenced_type": "sk_filter"
      },
      {
        "declaration": "struct socket_wq * sk_wq;",
        "offset": "256",
        "size_bytes": "8",
        "referenced_type": "socket_wq"
      },
      {
        "declaration": "struct socket_wq * sk_wq_raw;",
        "offset": "256",
        "size_bytes": "8",
        "referenced_type": "socket_wq"
      },
      {
        "declaration": "};",
        "offset": "256",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "void                       (*sk_data_ready)(struct sock *);",
        "offset": "264",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long int                   sk_rcvtimeo;",
        "offset": "272",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "int                        sk_rcvlowat;",
        "offset": "280",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       __cacheline_group_end__sock_read_rx[0];",
        "offset": "284",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       __cacheline_group_begin__sock_read_rxtx[0];",
        "offset": "284",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "int                        sk_err;",
        "offset": "284",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct socket *            sk_socket;",
        "offset": "288",
        "size_bytes": "8",
        "referenced_type": "socket"
      },
      {
        "declaration": "struct mem_cgroup *        sk_memcg;",
        "offset": "296",
        "size_bytes": "8",
        "referenced_type": "mem_cgroup"
      },
      {
        "declaration": "struct xfrm_policy *       sk_policy[2];",
        "offset": "304",
        "size_bytes": "16",
        "referenced_type": "xfrm_policy"
      },
      {
        "declaration": "__u8                       __cacheline_group_end__sock_read_rxtx[0];",
        "offset": "320",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       __cacheline_group_begin__sock_write_rxtx[0];",
        "offset": "320",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "socket_lock_t              sk_lock;",
        "offset": "320",
        "size_bytes": "32",
        "referenced_type": null
      },
      {
        "declaration": "u32                        sk_reserved_mem;",
        "offset": "352",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        sk_forward_alloc;",
        "offset": "356",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u32                        sk_tsflags;",
        "offset": "360",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       __cacheline_group_end__sock_write_rxtx[0];",
        "offset": "364",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       __cacheline_group_begin__sock_write_tx[0];",
        "offset": "364",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "int                        sk_write_pending;",
        "offset": "364",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "atomic_t                   sk_omem_alloc;",
        "offset": "368",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        sk_sndbuf;",
        "offset": "372",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        sk_wmem_queued;",
        "offset": "376",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "refcount_t                 sk_wmem_alloc;",
        "offset": "380",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          sk_tsq_flags;",
        "offset": "384",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct sk_buff *   sk_send_head;",
        "offset": "392",
        "size_bytes": "8",
        "referenced_type": "sk_buff"
      },
      {
        "declaration": "struct rb_root     tcp_rtx_queue;",
        "offset": "392",
        "size_bytes": "8",
        "referenced_type": "rb_root"
      },
      {
        "declaration": "};",
        "offset": "392",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct sk_buff_head        sk_write_queue;",
        "offset": "400",
        "size_bytes": "24",
        "referenced_type": "sk_buff_head"
      },
      {
        "declaration": "u32                        sk_dst_pending_confirm;",
        "offset": "424",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u32                        sk_pacing_status;",
        "offset": "428",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct page_frag           sk_frag;",
        "offset": "432",
        "size_bytes": "16",
        "referenced_type": "page_frag"
      },
      {
        "declaration": "struct timer_list          sk_timer;",
        "offset": "448",
        "size_bytes": "40",
        "referenced_type": "timer_list"
      },
      {
        "declaration": "long unsigned int          sk_pacing_rate;",
        "offset": "488",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "atomic_t                   sk_zckey;",
        "offset": "496",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "atomic_t                   sk_tskey;",
        "offset": "500",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       __cacheline_group_end__sock_write_tx[0];",
        "offset": "504",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       __cacheline_group_begin__sock_read_tx[0];",
        "offset": "504",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          sk_max_pacing_rate;",
        "offset": "504",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long int                   sk_sndtimeo;",
        "offset": "512",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "u32                        sk_priority;",
        "offset": "520",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u32                        sk_mark;",
        "offset": "524",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct dst_entry *         sk_dst_cache;",
        "offset": "528",
        "size_bytes": "8",
        "referenced_type": "dst_entry"
      },
      {
        "declaration": "netdev_features_t          sk_route_caps;",
        "offset": "536",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "u16                        sk_gso_type;",
        "offset": "544",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "u16                        sk_gso_max_segs;",
        "offset": "546",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               sk_gso_max_size;",
        "offset": "548",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "gfp_t                      sk_allocation;",
        "offset": "552",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u32                        sk_txhash;",
        "offset": "556",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u8                         sk_pacing_shift;",
        "offset": "560",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "bool                       sk_use_task_frag;",
        "offset": "561",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       __cacheline_group_end__sock_read_tx[0];",
        "offset": "562",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "u8                         sk_gso_disabled:1;",
        "offset": "562: 0",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "u8                         sk_kern_sock:1;",
        "offset": "562: 1",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "u8                         sk_no_check_tx:1;",
        "offset": "562: 2",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "u8                         sk_no_check_rx:1;",
        "offset": "562: 3",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "u8                         sk_shutdown;",
        "offset": "563",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "u16                        sk_type;",
        "offset": "564",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "u16                        sk_protocol;",
        "offset": "566",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          sk_lingertime;",
        "offset": "568",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct proto *             sk_prot_creator;",
        "offset": "576",
        "size_bytes": "8",
        "referenced_type": "proto"
      },
      {
        "declaration": "rwlock_t                   sk_callback_lock;",
        "offset": "584",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "int                        sk_err_soft;",
        "offset": "592",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u32                        sk_ack_backlog;",
        "offset": "596",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u32                        sk_max_ack_backlog;",
        "offset": "600",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "kuid_t                     sk_uid;",
        "offset": "604",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "spinlock_t                 sk_peer_lock;",
        "offset": "608",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int                        sk_bind_phc;",
        "offset": "612",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct pid *               sk_peer_pid;",
        "offset": "616",
        "size_bytes": "8",
        "referenced_type": "pid"
      },
      {
        "declaration": "const struct cred  *       sk_peer_cred;",
        "offset": "624",
        "size_bytes": "8",
        "referenced_type": "cred"
      },
      {
        "declaration": "ktime_t                    sk_stamp;",
        "offset": "632",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "int                        sk_disconnects;",
        "offset": "640",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u8                         sk_txrehash;",
        "offset": "644",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "u8                         sk_clockid;",
        "offset": "645",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "u8                         sk_txtime_deadline_mode:1;",
        "offset": "646: 0",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "u8                         sk_txtime_report_errors:1;",
        "offset": "646: 1",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "u8                         sk_txtime_unused:6;",
        "offset": "646: 2",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "void *                     sk_user_data;",
        "offset": "648",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "void *                     sk_security;",
        "offset": "656",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct sock_cgroup_data    sk_cgrp_data;",
        "offset": "664",
        "size_bytes": "16",
        "referenced_type": "sock_cgroup_data"
      },
      {
        "declaration": "void                       (*sk_state_change)(struct sock *);",
        "offset": "680",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "void                       (*sk_write_space)(struct sock *);",
        "offset": "688",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "void                       (*sk_error_report)(struct sock *);",
        "offset": "696",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "int                        (*sk_backlog_rcv)(struct sock *, struct sk_buff *);",
        "offset": "704",
        "size_bytes": "8",
        "referenced_type": "sk_buff"
      },
      {
        "declaration": "void                       (*sk_destruct)(struct sock *);",
        "offset": "712",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct sock_reuseport *    sk_reuseport_cb;",
        "offset": "720",
        "size_bytes": "8",
        "referenced_type": "sock_reuseport"
      },
      {
        "declaration": "struct bpf_local_storage * sk_bpf_storage;",
        "offset": "728",
        "size_bytes": "8",
        "referenced_type": "bpf_local_storage"
      },
      {
        "declaration": "struct callback_head       sk_rcu;",
        "offset": "736",
        "size_bytes": "16",
        "referenced_type": "callback_head"
      },
      {
        "declaration": "netns_tracker              ns_tracker;",
        "offset": "752",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "struct xarray              sk_user_frags;",
        "offset": "752",
        "size_bytes": "16",
        "referenced_type": "xarray"
      }
    ],
    "command": {
      "program": "/usr/bin/pahole",
      "args": [
        "--jobs=1",
        "-F",
        "btf",
        "-C",
        "sock",
        "/sys/kernel/btf/vmlinux"
      ],
      "stdout": "struct sock {\n\tstruct sock_common         __sk_common;          /*     0   136 */\n\t/* --- cacheline 2 boundary (128 bytes) was 8 bytes ago --- */\n\t__u8                       __cacheline_group_begin__sock_write_rx[0]; /*   136     0 */\n\tatomic_t                   sk_drops;             /*   136     4 */\n\t__s32                      sk_peek_off;          /*   140     4 */\n\tstruct sk_buff_head        sk_error_queue;       /*   144    24 */\n\tstruct sk_buff_head        sk_receive_queue;     /*   168    24 */\n\t/* --- cacheline 3 boundary (192 bytes) --- */\n\tstruct {\n\t\tatomic_t           rmem_alloc;           /*   192     4 */\n\t\tint                len;                  /*   196     4 */\n\t\tstruct sk_buff *   head;                 /*   200     8 */\n\t\tstruct sk_buff *   tail;                 /*   208     8 */\n\t} sk_backlog;                                    /*   192    24 */\n\t__u8                       __cacheline_group_end__sock_write_rx[0]; /*   216     0 */\n\t__u8                       __cacheline_group_begin__sock_read_rx[0]; /*   216     0 */\n\tstruct dst_entry *         sk_rx_dst;            /*   216     8 */\n\tint                        sk_rx_dst_ifindex;    /*   224     4 */\n\tu32                        sk_rx_dst_cookie;     /*   228     4 */\n\tunsigned int               sk_ll_usec;           /*   232     4 */\n\tunsigned int               sk_napi_id;           /*   236     4 */\n\tu16                        sk_busy_poll_budget;  /*   240     2 */\n\tu8                         sk_prefer_busy_poll;  /*   242     1 */\n\tu8                         sk_userlocks;         /*   243     1 */\n\tint                        sk_rcvbuf;            /*   244     4 */\n\tstruct sk_filter *         sk_filter;            /*   248     8 */\n\t/* --- cacheline 4 boundary (256 bytes) --- */\n\tunion {\n\t\tstruct socket_wq * sk_wq;                /*   256     8 */\n\t\tstruct socket_wq * sk_wq_raw;            /*   256     8 */\n\t};                                               /*   256     8 */\n\tvoid                       (*sk_data_ready)(struct sock *); /*   264     8 */\n\tlong int                   sk_rcvtimeo;          /*   272     8 */\n\tint                        sk_rcvlowat;          /*   280     4 */\n\t__u8                       __cacheline_group_end__sock_read_rx[0]; /*   284     0 */\n\t__u8                       __cacheline_group_begin__sock_read_rxtx[0]; /*   284     0 */\n\tint                        sk_err;               /*   284     4 */\n\tstruct socket *            sk_socket;            /*   288     8 */\n\tstruct mem_cgroup *        sk_memcg;             /*   296     8 */\n\tstruct xfrm_policy *       sk_policy[2];         /*   304    16 */\n\t/* --- cacheline 5 boundary (320 bytes) --- */\n\t__u8                       __cacheline_group_end__sock_read_rxtx[0]; /*   320     0 */\n\t__u8                       __cacheline_group_begin__sock_write_rxtx[0]; /*   320     0 */\n\tsocket_lock_t              sk_lock;              /*   320    32 */\n\tu32                        sk_reserved_mem;      /*   352     4 */\n\tint                        sk_forward_alloc;     /*   356     4 */\n\tu32                        sk_tsflags;           /*   360     4 */\n\t__u8                       __cacheline_group_end__sock_write_rxtx[0]; /*   364     0 */\n\t__u8                       __cacheline_group_begin__sock_write_tx[0]; /*   364     0 */\n\tint                        sk_write_pending;     /*   364     4 */\n\tatomic_t                   sk_omem_alloc;        /*   368     4 */\n\tint                        sk_sndbuf;            /*   372     4 */\n\tint                        sk_wmem_queued;       /*   376     4 */\n\trefcount_t                 sk_wmem_alloc;        /*   380     4 */\n\t/* --- cacheline 6 boundary (384 bytes) --- */\n\tlong unsigned int          sk_tsq_flags;         /*   384     8 */\n\tunion {\n\t\tstruct sk_buff *   sk_send_head;         /*   392     8 */\n\t\tstruct rb_root     tcp_rtx_queue;        /*   392     8 */\n\t};                                               /*   392     8 */\n\tstruct sk_buff_head        sk_write_queue;       /*   400    24 */\n\tu32                        sk_dst_pending_confirm; /*   424     4 */\n\tu32                        sk_pacing_status;     /*   428     4 */\n\tstruct page_frag           sk_frag;              /*   432    16 */\n\t/* --- cacheline 7 boundary (448 bytes) --- */\n\tstruct timer_list          sk_timer;             /*   448    40 */\n\n\t/* XXX last struct has 4 bytes of padding */\n\n\tlong unsigned int          sk_pacing_rate;       /*   488     8 */\n\tatomic_t                   sk_zckey;             /*   496     4 */\n\tatomic_t                   sk_tskey;             /*   500     4 */\n\t__u8                       __cacheline_group_end__sock_write_tx[0]; /*   504     0 */\n\t__u8                       __cacheline_group_begin__sock_read_tx[0]; /*   504     0 */\n\tlong unsigned int          sk_max_pacing_rate;   /*   504     8 */\n\t/* --- cacheline 8 boundary (512 bytes) --- */\n\tlong int                   sk_sndtimeo;          /*   512     8 */\n\tu32                        sk_priority;          /*   520     4 */\n\tu32                        sk_mark;              /*   524     4 */\n\tstruct dst_entry *         sk_dst_cache;         /*   528     8 */\n\tnetdev_features_t          sk_route_caps;        /*   536     8 */\n\tu16                        sk_gso_type;          /*   544     2 */\n\tu16                        sk_gso_max_segs;      /*   546     2 */\n\tunsigned int               sk_gso_max_size;      /*   548     4 */\n\tgfp_t                      sk_allocation;        /*   552     4 */\n\tu32                        sk_txhash;            /*   556     4 */\n\tu8                         sk_pacing_shift;      /*   560     1 */\n\tbool                       sk_use_task_frag;     /*   561     1 */\n\t__u8                       __cacheline_group_end__sock_read_tx[0]; /*   562     0 */\n\tu8                         sk_gso_disabled:1;    /*   562: 0  1 */\n\tu8                         sk_kern_sock:1;       /*   562: 1  1 */\n\tu8                         sk_no_check_tx:1;     /*   562: 2  1 */\n\tu8                         sk_no_check_rx:1;     /*   562: 3  1 */\n\n\t/* XXX 4 bits hole, try to pack */\n\n\tu8                         sk_shutdown;          /*   563     1 */\n\tu16                        sk_type;              /*   564     2 */\n\tu16                        sk_protocol;          /*   566     2 */\n\tlong unsigned int          sk_lingertime;        /*   568     8 */\n\t/* --- cacheline 9 boundary (576 bytes) --- */\n\tstruct proto *             sk_prot_creator;      /*   576     8 */\n\trwlock_t                   sk_callback_lock;     /*   584     8 */\n\tint                        sk_err_soft;          /*   592     4 */\n\tu32                        sk_ack_backlog;       /*   596     4 */\n\tu32                        sk_max_ack_backlog;   /*   600     4 */\n\tkuid_t                     sk_uid;               /*   604     4 */\n\tspinlock_t                 sk_peer_lock;         /*   608     4 */\n\tint                        sk_bind_phc;          /*   612     4 */\n\tstruct pid *               sk_peer_pid;          /*   616     8 */\n\tconst struct cred  *       sk_peer_cred;         /*   624     8 */\n\tktime_t                    sk_stamp;             /*   632     8 */\n\t/* --- cacheline 10 boundary (640 bytes) --- */\n\tint                        sk_disconnects;       /*   640     4 */\n\tu8                         sk_txrehash;          /*   644     1 */\n\tu8                         sk_clockid;           /*   645     1 */\n\tu8                         sk_txtime_deadline_mode:1; /*   646: 0  1 */\n\tu8                         sk_txtime_report_errors:1; /*   646: 1  1 */\n\tu8                         sk_txtime_unused:6;   /*   646: 2  1 */\n\n\t/* XXX 1 byte hole, try to pack */\n\n\tvoid *                     sk_user_data;         /*   648     8 */\n\tvoid *                     sk_security;          /*   656     8 */\n\tstruct sock_cgroup_data    sk_cgrp_data;         /*   664    16 */\n\n\t/* XXX last struct has 2 bytes of padding */\n\n\tvoid                       (*sk_state_change)(struct sock *); /*   680     8 */\n\tvoid                       (*sk_write_space)(struct sock *); /*   688     8 */\n\tvoid                       (*sk_error_report)(struct sock *); /*   696     8 */\n\t/* --- cacheline 11 boundary (704 bytes) --- */\n\tint                        (*sk_backlog_rcv)(struct sock *, struct sk_buff *); /*   704     8 */\n\tvoid                       (*sk_destruct)(struct sock *); /*   712     8 */\n\tstruct sock_reuseport *    sk_reuseport_cb;      /*   720     8 */\n\tstruct bpf_local_storage * sk_bpf_storage;       /*   728     8 */\n\tstruct callback_head       sk_rcu;               /*   736    16 */\n\tnetns_tracker              ns_tracker;           /*   752     0 */\n\tstruct xarray              sk_user_frags;        /*   752    16 */\n\n\t/* size: 768, cachelines: 12, members: 106 */\n\t/* sum members: 765, holes: 1, sum holes: 1 */\n\t/* sum bitfield members: 12 bits, bit holes: 1, sum bit holes: 4 bits */\n\t/* paddings: 2, sum paddings: 6 */\n};\n",
      "stderr": "BTF: idx: 70906, Unknown kind 17\nBTF: idx: 70909, Unknown kind 17\nBTF: idx: 70937, Unknown kind 17\nBTF: idx: 70940, Unknown kind 17\nBTF: idx: 70943, Unknown kind 17\nBTF: idx: 70952, Unknown kind 17\nBTF: idx: 70964, Unknown kind 17\nBTF: idx: 71005, Unknown kind 17\nBTF: idx: 71040, Unknown kind 17\nBTF: idx: 71043, Unknown kind 17\nBTF: idx: 71046, Unknown kind 17\nBTF: idx: 71049, Unknown kind 17\nBTF: idx: 71052, Unknown kind 17\nBTF: idx: 71055, Unknown kind 17\nBTF: idx: 71058, Unknown kind 17\nBTF: idx: 71061, Unknown kind 17\nBTF: idx: 71064, Unknown kind 17\nBTF: idx: 71067, Unknown kind 17\nBTF: idx: 71069, Unknown kind 17\nBTF: idx: 71071, Unknown kind 17\nBTF: idx: 71073, Unknown kind 17\nBTF: idx: 71075, Unknown kind 17\nBTF: idx: 71077, Unknown kind 17\nBTF: idx: 71080, Unknown kind 17\nBTF: idx: 71082, Unknown kind 17\nBTF: idx: 71086, Unknown kind 17\nBTF: idx: 71088, Unknown kind 17\nBTF: idx: 71090, Unknown kind 17\nBTF: idx: 71093, Unknown kind 17\nBTF: idx: 71095, Unknown kind 17\nBTF: idx: 71098, Unknown kind 17\nBTF: idx: 71100, Unknown kind 17\nBTF: idx: 71102, Unknown kind 17\nBTF: idx: 71107, Unknown kind 17\nBTF: idx: 71110, Unknown kind 17\nBTF: idx: 71113, Unknown kind 17\nBTF: idx: 71118, Unknown kind 17\nBTF: idx: 71120, Unknown kind 17\nBTF: idx: 71150, Unknown kind 17\nBTF: idx: 71153, Unknown kind 17\nBTF: idx: 71156, Unknown kind 17\nBTF: idx: 71159, Unknown kind 17\nBTF: idx: 71162, Unknown kind 17\nBTF: idx: 71165, Unknown kind 17\nBTF: idx: 71168, Unknown kind 17\nBTF: idx: 71219, Unknown kind 17\nBTF: idx: 71224, Unknown kind 17\nBTF: idx: 71231, Unknown kind 17\nBTF: idx: 71236, Unknown kind 17\nBTF: idx: 71241, Unknown kind 17\nBTF: idx: 71243, Unknown kind 17\nBTF: idx: 71251, Unknown kind 17\nBTF: idx: 71254, Unknown kind 17\nBTF: idx: 71256, Unknown kind 17\nBTF: idx: 71290, Unknown kind 17\nBTF: idx: 71361, Unknown kind 17\nBTF: idx: 71365, Unknown kind 17\nBTF: idx: 71426, Unknown kind 17\nBTF: idx: 71479, Unknown kind 17\nBTF: idx: 71482, Unknown kind 17\nBTF: idx: 71485, Unknown kind 17\nBTF: idx: 71504, Unknown kind 17\nBTF: idx: 71507, Unknown kind 17\nBTF: idx: 71510, Unknown kind 17\nBTF: idx: 71513, Unknown kind 17\nBTF: idx: 71516, Unknown kind 17\nBTF: idx: 71519, Unknown kind 17\nBTF: idx: 71567, Unknown kind 17\nBTF: idx: 71570, Unknown kind 17\nBTF: idx: 71573, Unknown kind 17\nBTF: idx: 71586, Unknown kind 17\nBTF: idx: 71591, Unknown kind 17\nBTF: idx: 71594, Unknown kind 17\nBTF: idx: 71600, Unknown kind 17\nBTF: idx: 71603, Unknown kind 17\nBTF: idx: 71606, Unknown kind 17\nBTF: idx: 71692, Unknown kind 17\nBTF: idx: 71696, Unknown kind 17\nBTF: idx: 71701, Unknown kind 17\nBTF: idx: 71762, Unknown kind 17\nBTF: idx: 71764, Unknown kind 17\nBTF: idx: 71767, Unknown kind 17\nBTF: idx: 71769, Unknown kind 17\nBTF: idx: 71789, Unknown kind 17\nBTF: idx: 71792, Unknown kind 17\nBTF: idx: 72348, Unknown kind 17\nBTF: idx: 72391, Unknown kind 17\nBTF: idx: 72394, Unknown kind 17\nBTF: idx: 72397, Unknown kind 17\nBTF: idx: 72449, Unknown kind 17\nBTF: idx: 72464, Unknown kind 17\nBTF: idx: 72495, Unknown kind 17\nBTF: idx: 72507, Unknown kind 17\nBTF: idx: 72509, Unknown kind 17\nBTF: idx: 72531, Unknown kind 17\nBTF: idx: 72533, Unknown kind 17\nBTF: idx: 72681, Unknown kind 17\nBTF: idx: 72694, Unknown kind 17\nBTF: idx: 72697, Unknown kind 17\nBTF: idx: 72700, Unknown kind 17\nBTF: idx: 72702, Unknown kind 17\nBTF: idx: 72704, Unknown kind 17\nBTF: idx: 72707, Unknown kind 17\nBTF: idx: 72716, Unknown kind 17\nBTF: idx: 72773, Unknown kind 17\nBTF: idx: 72775, Unknown kind 17\nBTF: idx: 72790, Unknown kind 17\nBTF: idx: 72866, Unknown kind 17\nBTF: idx: 72869, Unknown kind 17\nBTF: idx: 72879, Unknown kind 17\nBTF: idx: 72907, Unknown kind 17\nBTF: idx: 72941, Unknown kind 17\nBTF: idx: 72952, Unknown kind 17\nBTF: idx: 73037, Unknown kind 17\nBTF: idx: 73040, Unknown kind 17\nBTF: idx: 73043, Unknown kind 17\nBTF: idx: 73047, Unknown kind 17\nBTF: idx: 73061, Unknown kind 17\nBTF: idx: 73117, Unknown kind 17\nBTF: idx: 73232, Unknown kind 17\nBTF: idx: 73235, Unknown kind 17\nBTF: idx: 73238, Unknown kind 17\nBTF: idx: 73252, Unknown kind 17\nBTF: idx: 73255, Unknown kind 17\nBTF: idx: 73264, Unknown kind 17\nBTF: idx: 73278, Unknown kind 17\nBTF: idx: 73281, Unknown kind 17\nBTF: idx: 73284, Unknown kind 17\nBTF: idx: 73297, Unknown kind 17\nBTF: idx: 77114, Unknown kind 17\nBTF: idx: 77121, Unknown kind 17\nBTF: idx: 81080, Unknown kind 17\nBTF: idx: 81082, Unknown kind 17\nBTF: idx: 81085, Unknown kind 17\nBTF: idx: 81087, Unknown kind 17\nBTF: idx: 81089, Unknown kind 17\nBTF: idx: 81092, Unknown kind 17\nBTF: idx: 130656, Unknown kind 17\nBTF: idx: 130917, Unknown kind 17\nBTF: idx: 130919, Unknown kind 17\nBTF: idx: 130921, Unknown kind 17\nBTF: idx: 130990, Unknown kind 17\n",
      "exit_code": 0,
      "timed_out": false,
      "output_truncated": false,
      "successful": true
    },
    "warnings": [
      "pahole emitted diagnostics: treat this report as partial and inspect stderr. Unsupported BTF kinds may require a newer pahole/libbpf; missing types or annotations are not proof of kernel absence."
    ],
    "limitations": [
      "Type metadata only: no live object values, kernel addresses, memory reads, pointer dereferencing or selected-PID task_struct lookup.",
      "Offsets vary with kernel build, configuration, compiler, architecture and layout randomization; they are not a stable ABI.",
      "Member annotations are preserved as printed by pahole. Nested types, unions and bitfields can overlap; do not sum member sizes. Unparsed lines remain in the full layout.",
      "Cacheline counts and boundaries in pahole output use the tool's rendering assumptions, not measured hardware cache topology.",
      "Source metadata is checked before/after, not an atomic content snapshot. One inspection at a time; each layout command is bounded to 5s, 1 MiB stdout and 32 KiB stderr; sources to 512 MiB."
    ]
  },
  "sk_buff": {
    "schema_version": 1,
    "type_name": "sk_buff",
    "captured_unix_ms": "1798034598048",
    "collector_kernel_release": "6.12.76-linuxkit",
    "collector_architecture": "aarch64",
    "tool_version": "v1.24",
    "source": {
      "path": "/sys/kernel/btf/vmlinux",
      "format": "btf",
      "file_bytes": "6334868",
      "device": "74",
      "inode": "643",
      "relationship_to_running_kernel": "Standard running-kernel BTF sysfs source in the collector's mount namespace; not an independent build-ID verification."
    },
    "size_bytes": "232",
    "members": [
      {
        "declaration": "struct sk_buff * next;",
        "offset": "0",
        "size_bytes": "8",
        "referenced_type": "sk_buff"
      },
      {
        "declaration": "struct sk_buff * prev;",
        "offset": "8",
        "size_bytes": "8",
        "referenced_type": "sk_buff"
      },
      {
        "declaration": "struct net_device * dev;",
        "offset": "16",
        "size_bytes": "8",
        "referenced_type": "net_device"
      },
      {
        "declaration": "long unsigned int dev_scratch;",
        "offset": "16",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "16",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "0",
        "size_bytes": "24",
        "referenced_type": null
      },
      {
        "declaration": "struct rb_node     rbnode;",
        "offset": "0",
        "size_bytes": "24",
        "referenced_type": "rb_node"
      },
      {
        "declaration": "struct list_head   list;",
        "offset": "0",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct llist_node  ll_node;",
        "offset": "0",
        "size_bytes": "8",
        "referenced_type": "llist_node"
      },
      {
        "declaration": "};",
        "offset": "0",
        "size_bytes": "24",
        "referenced_type": null
      },
      {
        "declaration": "struct sock *              sk;",
        "offset": "24",
        "size_bytes": "8",
        "referenced_type": "sock"
      },
      {
        "declaration": "ktime_t            tstamp;",
        "offset": "32",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "u64                skb_mstamp_ns;",
        "offset": "32",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "32",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "char                       cb[48];",
        "offset": "40",
        "size_bytes": "48",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int _skb_refdst;",
        "offset": "88",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "void       (*destructor)(struct sk_buff *);",
        "offset": "96",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "88",
        "size_bytes": "16",
        "referenced_type": null
      },
      {
        "declaration": "struct list_head   tcp_tsorted_anchor;",
        "offset": "88",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "long unsigned int  _sk_redir;",
        "offset": "88",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "88",
        "size_bytes": "16",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int          _nfct;",
        "offset": "104",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               len;",
        "offset": "112",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               data_len;",
        "offset": "116",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u16                      mac_len;",
        "offset": "120",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16                      hdr_len;",
        "offset": "122",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16                      queue_mapping;",
        "offset": "124",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       __cloned_offset[0];",
        "offset": "126",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       cloned:1;",
        "offset": "126: 0",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       nohdr:1;",
        "offset": "126: 1",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       fclone:2;",
        "offset": "126: 2",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       peeked:1;",
        "offset": "126: 4",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       head_frag:1;",
        "offset": "126: 5",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       pfmemalloc:1;",
        "offset": "126: 6",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       pp_recycle:1;",
        "offset": "126: 7",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8                       active_extensions;",
        "offset": "127",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       __pkt_type_offset[0];",
        "offset": "128",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "__u8       pkt_type:3;",
        "offset": "128: 0",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       ignore_df:1;",
        "offset": "128: 3",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       dst_pending_confirm:1;",
        "offset": "128: 4",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       ip_summed:2;",
        "offset": "128: 5",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       ooo_okay:1;",
        "offset": "128: 7",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       __mono_tc_offset[0];",
        "offset": "129",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "__u8       tstamp_type:2;",
        "offset": "129: 0",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       tc_at_ingress:1;",
        "offset": "129: 2",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       tc_skip_classify:1;",
        "offset": "129: 3",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       remcsum_offload:1;",
        "offset": "129: 4",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       csum_complete_sw:1;",
        "offset": "129: 5",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       csum_level:2;",
        "offset": "129: 6",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       inner_protocol_type:1;",
        "offset": "130: 0",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       l4_hash:1;",
        "offset": "130: 1",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       sw_hash:1;",
        "offset": "130: 2",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       no_fcs:1;",
        "offset": "130: 3",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       encapsulation:1;",
        "offset": "130: 4",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       encap_hdr_csum:1;",
        "offset": "130: 5",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       csum_valid:1;",
        "offset": "130: 6",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       ndisc_nodetype:2;",
        "offset": "131: 0",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       ipvs_property:1;",
        "offset": "131: 2",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       nf_trace:1;",
        "offset": "131: 3",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       offload_fwd_mark:1;",
        "offset": "131: 4",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       offload_l3_fwd_mark:1;",
        "offset": "131: 5",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       redirected:1;",
        "offset": "131: 6",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       nf_skip_egress:1;",
        "offset": "131: 7",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       slow_gro:1;",
        "offset": "132: 0",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       csum_not_inet:1;",
        "offset": "132: 1",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       unreadable:1;",
        "offset": "132: 2",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u16      tc_index;",
        "offset": "134",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "u16        alloc_cpu;",
        "offset": "136",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__wsum csum;",
        "offset": "140",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u16  csum_start;",
        "offset": "140",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16  csum_offset;",
        "offset": "142",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "140",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "140",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u32      priority;",
        "offset": "144",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int        skb_iif;",
        "offset": "148",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u32      hash;",
        "offset": "152",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u32 vlan_all;",
        "offset": "156",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__be16 vlan_proto;",
        "offset": "156",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16  vlan_tci;",
        "offset": "158",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "156",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "156",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int napi_id;",
        "offset": "160",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int sender_cpu;",
        "offset": "160",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "160",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u32      secmark;",
        "offset": "164",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u32 mark;",
        "offset": "168",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u32 reserved_tailroom;",
        "offset": "168",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "168",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__be16 inner_protocol;",
        "offset": "172",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u8 inner_ipproto;",
        "offset": "172",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "172",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16      inner_transport_header;",
        "offset": "174",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16      inner_network_header;",
        "offset": "176",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16      inner_mac_header;",
        "offset": "178",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__be16     protocol;",
        "offset": "180",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16      transport_header;",
        "offset": "182",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16      network_header;",
        "offset": "184",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16      mac_header;",
        "offset": "186",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "128",
        "size_bytes": "60",
        "referenced_type": null
      },
      {
        "declaration": "__u8       __pkt_type_offset[0];",
        "offset": "128",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "__u8       pkt_type:3;",
        "offset": "128: 0",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       ignore_df:1;",
        "offset": "128: 3",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       dst_pending_confirm:1;",
        "offset": "128: 4",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       ip_summed:2;",
        "offset": "128: 5",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       ooo_okay:1;",
        "offset": "128: 7",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       __mono_tc_offset[0];",
        "offset": "129",
        "size_bytes": "0",
        "referenced_type": null
      },
      {
        "declaration": "__u8       tstamp_type:2;",
        "offset": "129: 0",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       tc_at_ingress:1;",
        "offset": "129: 2",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       tc_skip_classify:1;",
        "offset": "129: 3",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       remcsum_offload:1;",
        "offset": "129: 4",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       csum_complete_sw:1;",
        "offset": "129: 5",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       csum_level:2;",
        "offset": "129: 6",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       inner_protocol_type:1;",
        "offset": "130: 0",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       l4_hash:1;",
        "offset": "130: 1",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       sw_hash:1;",
        "offset": "130: 2",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       no_fcs:1;",
        "offset": "130: 3",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       encapsulation:1;",
        "offset": "130: 4",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       encap_hdr_csum:1;",
        "offset": "130: 5",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       csum_valid:1;",
        "offset": "130: 6",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       ndisc_nodetype:2;",
        "offset": "131: 0",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       ipvs_property:1;",
        "offset": "131: 2",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       nf_trace:1;",
        "offset": "131: 3",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       offload_fwd_mark:1;",
        "offset": "131: 4",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       offload_l3_fwd_mark:1;",
        "offset": "131: 5",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       redirected:1;",
        "offset": "131: 6",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       nf_skip_egress:1;",
        "offset": "131: 7",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       slow_gro:1;",
        "offset": "132: 0",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       csum_not_inet:1;",
        "offset": "132: 1",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u8       unreadable:1;",
        "offset": "132: 2",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "__u16      tc_index;",
        "offset": "134",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "u16        alloc_cpu;",
        "offset": "136",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__wsum csum;",
        "offset": "140",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u16  csum_start;",
        "offset": "140",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16  csum_offset;",
        "offset": "142",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "140",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "140",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u32      priority;",
        "offset": "144",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "int        skb_iif;",
        "offset": "148",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u32      hash;",
        "offset": "152",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "u32 vlan_all;",
        "offset": "156",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__be16 vlan_proto;",
        "offset": "156",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16  vlan_tci;",
        "offset": "158",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "156",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "156",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int napi_id;",
        "offset": "160",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int sender_cpu;",
        "offset": "160",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "160",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u32      secmark;",
        "offset": "164",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u32 mark;",
        "offset": "168",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__u32 reserved_tailroom;",
        "offset": "168",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "168",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "__be16 inner_protocol;",
        "offset": "172",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u8 inner_ipproto;",
        "offset": "172",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "172",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16      inner_transport_header;",
        "offset": "174",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16      inner_network_header;",
        "offset": "176",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16      inner_mac_header;",
        "offset": "178",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__be16     protocol;",
        "offset": "180",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16      transport_header;",
        "offset": "182",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16      network_header;",
        "offset": "184",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "__u16      mac_header;",
        "offset": "186",
        "size_bytes": "2",
        "referenced_type": null
      },
      {
        "declaration": "} headers;",
        "offset": "128",
        "size_bytes": "60",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "128",
        "size_bytes": "60",
        "referenced_type": null
      },
      {
        "declaration": "sk_buff_data_t             tail;",
        "offset": "188",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "sk_buff_data_t             end;",
        "offset": "192",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "unsigned char *            head;",
        "offset": "200",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "unsigned char *            data;",
        "offset": "208",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "unsigned int               truesize;",
        "offset": "216",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "refcount_t                 users;",
        "offset": "220",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct skb_ext *           extensions;",
        "offset": "224",
        "size_bytes": "8",
        "referenced_type": "skb_ext"
      }
    ],
    "command": {
      "program": "/usr/bin/pahole",
      "args": [
        "--jobs=1",
        "-F",
        "btf",
        "-C",
        "sk_buff",
        "/sys/kernel/btf/vmlinux"
      ],
      "stdout": "struct sk_buff {\n\tunion {\n\t\tstruct {\n\t\t\tstruct sk_buff * next;           /*     0     8 */\n\t\t\tstruct sk_buff * prev;           /*     8     8 */\n\t\t\tunion {\n\t\t\t\tstruct net_device * dev; /*    16     8 */\n\t\t\t\tlong unsigned int dev_scratch; /*    16     8 */\n\t\t\t};                               /*    16     8 */\n\t\t};                                       /*     0    24 */\n\t\tstruct rb_node     rbnode;               /*     0    24 */\n\t\tstruct list_head   list;                 /*     0    16 */\n\t\tstruct llist_node  ll_node;              /*     0     8 */\n\t};                                               /*     0    24 */\n\tstruct sock *              sk;                   /*    24     8 */\n\tunion {\n\t\tktime_t            tstamp;               /*    32     8 */\n\t\tu64                skb_mstamp_ns;        /*    32     8 */\n\t};                                               /*    32     8 */\n\tchar                       cb[48];               /*    40    48 */\n\t/* --- cacheline 1 boundary (64 bytes) was 24 bytes ago --- */\n\tunion {\n\t\tstruct {\n\t\t\tlong unsigned int _skb_refdst;   /*    88     8 */\n\t\t\tvoid       (*destructor)(struct sk_buff *); /*    96     8 */\n\t\t};                                       /*    88    16 */\n\t\tstruct list_head   tcp_tsorted_anchor;   /*    88    16 */\n\t\tlong unsigned int  _sk_redir;            /*    88     8 */\n\t};                                               /*    88    16 */\n\tlong unsigned int          _nfct;                /*   104     8 */\n\tunsigned int               len;                  /*   112     4 */\n\tunsigned int               data_len;             /*   116     4 */\n\t__u16                      mac_len;              /*   120     2 */\n\t__u16                      hdr_len;              /*   122     2 */\n\t__u16                      queue_mapping;        /*   124     2 */\n\t__u8                       __cloned_offset[0];   /*   126     0 */\n\t__u8                       cloned:1;             /*   126: 0  1 */\n\t__u8                       nohdr:1;              /*   126: 1  1 */\n\t__u8                       fclone:2;             /*   126: 2  1 */\n\t__u8                       peeked:1;             /*   126: 4  1 */\n\t__u8                       head_frag:1;          /*   126: 5  1 */\n\t__u8                       pfmemalloc:1;         /*   126: 6  1 */\n\t__u8                       pp_recycle:1;         /*   126: 7  1 */\n\t__u8                       active_extensions;    /*   127     1 */\n\t/* --- cacheline 2 boundary (128 bytes) --- */\n\tunion {\n\t\tstruct {\n\t\t\t__u8       __pkt_type_offset[0]; /*   128     0 */\n\t\t\t__u8       pkt_type:3;           /*   128: 0  1 */\n\t\t\t__u8       ignore_df:1;          /*   128: 3  1 */\n\t\t\t__u8       dst_pending_confirm:1; /*   128: 4  1 */\n\t\t\t__u8       ip_summed:2;          /*   128: 5  1 */\n\t\t\t__u8       ooo_okay:1;           /*   128: 7  1 */\n\t\t\t__u8       __mono_tc_offset[0];  /*   129     0 */\n\t\t\t__u8       tstamp_type:2;        /*   129: 0  1 */\n\t\t\t__u8       tc_at_ingress:1;      /*   129: 2  1 */\n\t\t\t__u8       tc_skip_classify:1;   /*   129: 3  1 */\n\t\t\t__u8       remcsum_offload:1;    /*   129: 4  1 */\n\t\t\t__u8       csum_complete_sw:1;   /*   129: 5  1 */\n\t\t\t__u8       csum_level:2;         /*   129: 6  1 */\n\t\t\t__u8       inner_protocol_type:1; /*   130: 0  1 */\n\t\t\t__u8       l4_hash:1;            /*   130: 1  1 */\n\t\t\t__u8       sw_hash:1;            /*   130: 2  1 */\n\t\t\t__u8       no_fcs:1;             /*   130: 3  1 */\n\t\t\t__u8       encapsulation:1;      /*   130: 4  1 */\n\t\t\t__u8       encap_hdr_csum:1;     /*   130: 5  1 */\n\t\t\t__u8       csum_valid:1;         /*   130: 6  1 */\n\n\t\t\t/* XXX 1 bit hole, try to pack */\n\n\t\t\t/* Force alignment to the next boundary: */\n\t\t\t__u8       :0;\n\n\t\t\t__u8       ndisc_nodetype:2;     /*   131: 0  1 */\n\t\t\t__u8       ipvs_property:1;      /*   131: 2  1 */\n\t\t\t__u8       nf_trace:1;           /*   131: 3  1 */\n\t\t\t__u8       offload_fwd_mark:1;   /*   131: 4  1 */\n\t\t\t__u8       offload_l3_fwd_mark:1; /*   131: 5  1 */\n\t\t\t__u8       redirected:1;         /*   131: 6  1 */\n\t\t\t__u8       nf_skip_egress:1;     /*   131: 7  1 */\n\t\t\t__u8       slow_gro:1;           /*   132: 0  1 */\n\t\t\t__u8       csum_not_inet:1;      /*   132: 1  1 */\n\t\t\t__u8       unreadable:1;         /*   132: 2  1 */\n\n\t\t\t/* XXX 5 bits hole, try to pack */\n\t\t\t/* XXX 1 byte hole, try to pack */\n\n\t\t\t__u16      tc_index;             /*   134     2 */\n\t\t\tu16        alloc_cpu;            /*   136     2 */\n\n\t\t\t/* XXX 2 bytes hole, try to pack */\n\n\t\t\tunion {\n\t\t\t\t__wsum csum;             /*   140     4 */\n\t\t\t\tstruct {\n\t\t\t\t\t__u16  csum_start; /*   140     2 */\n\t\t\t\t\t__u16  csum_offset; /*   142     2 */\n\t\t\t\t};                       /*   140     4 */\n\t\t\t};                               /*   140     4 */\n\t\t\t__u32      priority;             /*   144     4 */\n\t\t\tint        skb_iif;              /*   148     4 */\n\t\t\t__u32      hash;                 /*   152     4 */\n\t\t\tunion {\n\t\t\t\tu32 vlan_all;            /*   156     4 */\n\t\t\t\tstruct {\n\t\t\t\t\t__be16 vlan_proto; /*   156     2 */\n\t\t\t\t\t__u16  vlan_tci; /*   158     2 */\n\t\t\t\t};                       /*   156     4 */\n\t\t\t};                               /*   156     4 */\n\t\t\tunion {\n\t\t\t\tunsigned int napi_id;    /*   160     4 */\n\t\t\t\tunsigned int sender_cpu; /*   160     4 */\n\t\t\t};                               /*   160     4 */\n\t\t\t__u32      secmark;              /*   164     4 */\n\t\t\tunion {\n\t\t\t\t__u32 mark;              /*   168     4 */\n\t\t\t\t__u32 reserved_tailroom; /*   168     4 */\n\t\t\t};                               /*   168     4 */\n\t\t\tunion {\n\t\t\t\t__be16 inner_protocol;   /*   172     2 */\n\t\t\t\t__u8 inner_ipproto;      /*   172     1 */\n\t\t\t};                               /*   172     2 */\n\t\t\t__u16      inner_transport_header; /*   174     2 */\n\t\t\t__u16      inner_network_header; /*   176     2 */\n\t\t\t__u16      inner_mac_header;     /*   178     2 */\n\t\t\t__be16     protocol;             /*   180     2 */\n\t\t\t__u16      transport_header;     /*   182     2 */\n\t\t\t__u16      network_header;       /*   184     2 */\n\t\t\t__u16      mac_header;           /*   186     2 */\n\t\t};                                       /*   128    60 */\n\t\tstruct {\n\t\t\t__u8       __pkt_type_offset[0]; /*   128     0 */\n\t\t\t__u8       pkt_type:3;           /*   128: 0  1 */\n\t\t\t__u8       ignore_df:1;          /*   128: 3  1 */\n\t\t\t__u8       dst_pending_confirm:1; /*   128: 4  1 */\n\t\t\t__u8       ip_summed:2;          /*   128: 5  1 */\n\t\t\t__u8       ooo_okay:1;           /*   128: 7  1 */\n\t\t\t__u8       __mono_tc_offset[0];  /*   129     0 */\n\t\t\t__u8       tstamp_type:2;        /*   129: 0  1 */\n\t\t\t__u8       tc_at_ingress:1;      /*   129: 2  1 */\n\t\t\t__u8       tc_skip_classify:1;   /*   129: 3  1 */\n\t\t\t__u8       remcsum_offload:1;    /*   129: 4  1 */\n\t\t\t__u8       csum_complete_sw:1;   /*   129: 5  1 */\n\t\t\t__u8       csum_level:2;         /*   129: 6  1 */\n\t\t\t__u8       inner_protocol_type:1; /*   130: 0  1 */\n\t\t\t__u8       l4_hash:1;            /*   130: 1  1 */\n\t\t\t__u8       sw_hash:1;            /*   130: 2  1 */\n\t\t\t__u8       no_fcs:1;             /*   130: 3  1 */\n\t\t\t__u8       encapsulation:1;      /*   130: 4  1 */\n\t\t\t__u8       encap_hdr_csum:1;     /*   130: 5  1 */\n\t\t\t__u8       csum_valid:1;         /*   130: 6  1 */\n\n\t\t\t/* XXX 1 bit hole, try to pack */\n\n\t\t\t/* Force alignment to the next boundary: */\n\t\t\t__u8       :0;\n\n\t\t\t__u8       ndisc_nodetype:2;     /*   131: 0  1 */\n\t\t\t__u8       ipvs_property:1;      /*   131: 2  1 */\n\t\t\t__u8       nf_trace:1;           /*   131: 3  1 */\n\t\t\t__u8       offload_fwd_mark:1;   /*   131: 4  1 */\n\t\t\t__u8       offload_l3_fwd_mark:1; /*   131: 5  1 */\n\t\t\t__u8       redirected:1;         /*   131: 6  1 */\n\t\t\t__u8       nf_skip_egress:1;     /*   131: 7  1 */\n\t\t\t__u8       slow_gro:1;           /*   132: 0  1 */\n\t\t\t__u8       csum_not_inet:1;      /*   132: 1  1 */\n\t\t\t__u8       unreadable:1;         /*   132: 2  1 */\n\n\t\t\t/* XXX 5 bits hole, try to pack */\n\t\t\t/* XXX 1 byte hole, try to pack */\n\n\t\t\t__u16      tc_index;             /*   134     2 */\n\t\t\tu16        alloc_cpu;            /*   136     2 */\n\n\t\t\t/* XXX 2 bytes hole, try to pack */\n\n\t\t\tunion {\n\t\t\t\t__wsum csum;             /*   140     4 */\n\t\t\t\tstruct {\n\t\t\t\t\t__u16  csum_start; /*   140     2 */\n\t\t\t\t\t__u16  csum_offset; /*   142     2 */\n\t\t\t\t};                       /*   140     4 */\n\t\t\t};                               /*   140     4 */\n\t\t\t__u32      priority;             /*   144     4 */\n\t\t\tint        skb_iif;              /*   148     4 */\n\t\t\t__u32      hash;                 /*   152     4 */\n\t\t\tunion {\n\t\t\t\tu32 vlan_all;            /*   156     4 */\n\t\t\t\tstruct {\n\t\t\t\t\t__be16 vlan_proto; /*   156     2 */\n\t\t\t\t\t__u16  vlan_tci; /*   158     2 */\n\t\t\t\t};                       /*   156     4 */\n\t\t\t};                               /*   156     4 */\n\t\t\tunion {\n\t\t\t\tunsigned int napi_id;    /*   160     4 */\n\t\t\t\tunsigned int sender_cpu; /*   160     4 */\n\t\t\t};                               /*   160     4 */\n\t\t\t__u32      secmark;              /*   164     4 */\n\t\t\tunion {\n\t\t\t\t__u32 mark;              /*   168     4 */\n\t\t\t\t__u32 reserved_tailroom; /*   168     4 */\n\t\t\t};                               /*   168     4 */\n\t\t\tunion {\n\t\t\t\t__be16 inner_protocol;   /*   172     2 */\n\t\t\t\t__u8 inner_ipproto;      /*   172     1 */\n\t\t\t};                               /*   172     2 */\n\t\t\t__u16      inner_transport_header; /*   174     2 */\n\t\t\t__u16      inner_network_header; /*   176     2 */\n\t\t\t__u16      inner_mac_header;     /*   178     2 */\n\t\t\t__be16     protocol;             /*   180     2 */\n\t\t\t__u16      transport_header;     /*   182     2 */\n\t\t\t__u16      network_header;       /*   184     2 */\n\t\t\t__u16      mac_header;           /*   186     2 */\n\t\t} headers;                               /*   128    60 */\n\t};                                               /*   128    60 */\n\tsk_buff_data_t             tail;                 /*   188     4 */\n\t/* --- cacheline 3 boundary (192 bytes) --- */\n\tsk_buff_data_t             end;                  /*   192     4 */\n\n\t/* XXX 4 bytes hole, try to pack */\n\n\tunsigned char *            head;                 /*   200     8 */\n\tunsigned char *            data;                 /*   208     8 */\n\tunsigned int               truesize;             /*   216     4 */\n\trefcount_t                 users;                /*   220     4 */\n\tstruct skb_ext *           extensions;           /*   224     8 */\n\n\t/* size: 232, cachelines: 4, members: 28 */\n\t/* sum members: 227, holes: 1, sum holes: 4 */\n\t/* sum bitfield members: 8 bits (1 bytes) */\n\t/* last cacheline: 40 bytes */\n};\n",
      "stderr": "BTF: idx: 70906, Unknown kind 17\nBTF: idx: 70909, Unknown kind 17\nBTF: idx: 70937, Unknown kind 17\nBTF: idx: 70940, Unknown kind 17\nBTF: idx: 70943, Unknown kind 17\nBTF: idx: 70952, Unknown kind 17\nBTF: idx: 70964, Unknown kind 17\nBTF: idx: 71005, Unknown kind 17\nBTF: idx: 71040, Unknown kind 17\nBTF: idx: 71043, Unknown kind 17\nBTF: idx: 71046, Unknown kind 17\nBTF: idx: 71049, Unknown kind 17\nBTF: idx: 71052, Unknown kind 17\nBTF: idx: 71055, Unknown kind 17\nBTF: idx: 71058, Unknown kind 17\nBTF: idx: 71061, Unknown kind 17\nBTF: idx: 71064, Unknown kind 17\nBTF: idx: 71067, Unknown kind 17\nBTF: idx: 71069, Unknown kind 17\nBTF: idx: 71071, Unknown kind 17\nBTF: idx: 71073, Unknown kind 17\nBTF: idx: 71075, Unknown kind 17\nBTF: idx: 71077, Unknown kind 17\nBTF: idx: 71080, Unknown kind 17\nBTF: idx: 71082, Unknown kind 17\nBTF: idx: 71086, Unknown kind 17\nBTF: idx: 71088, Unknown kind 17\nBTF: idx: 71090, Unknown kind 17\nBTF: idx: 71093, Unknown kind 17\nBTF: idx: 71095, Unknown kind 17\nBTF: idx: 71098, Unknown kind 17\nBTF: idx: 71100, Unknown kind 17\nBTF: idx: 71102, Unknown kind 17\nBTF: idx: 71107, Unknown kind 17\nBTF: idx: 71110, Unknown kind 17\nBTF: idx: 71113, Unknown kind 17\nBTF: idx: 71118, Unknown kind 17\nBTF: idx: 71120, Unknown kind 17\nBTF: idx: 71150, Unknown kind 17\nBTF: idx: 71153, Unknown kind 17\nBTF: idx: 71156, Unknown kind 17\nBTF: idx: 71159, Unknown kind 17\nBTF: idx: 71162, Unknown kind 17\nBTF: idx: 71165, Unknown kind 17\nBTF: idx: 71168, Unknown kind 17\nBTF: idx: 71219, Unknown kind 17\nBTF: idx: 71224, Unknown kind 17\nBTF: idx: 71231, Unknown kind 17\nBTF: idx: 71236, Unknown kind 17\nBTF: idx: 71241, Unknown kind 17\nBTF: idx: 71243, Unknown kind 17\nBTF: idx: 71251, Unknown kind 17\nBTF: idx: 71254, Unknown kind 17\nBTF: idx: 71256, Unknown kind 17\nBTF: idx: 71290, Unknown kind 17\nBTF: idx: 71361, Unknown kind 17\nBTF: idx: 71365, Unknown kind 17\nBTF: idx: 71426, Unknown kind 17\nBTF: idx: 71479, Unknown kind 17\nBTF: idx: 71482, Unknown kind 17\nBTF: idx: 71485, Unknown kind 17\nBTF: idx: 71504, Unknown kind 17\nBTF: idx: 71507, Unknown kind 17\nBTF: idx: 71510, Unknown kind 17\nBTF: idx: 71513, Unknown kind 17\nBTF: idx: 71516, Unknown kind 17\nBTF: idx: 71519, Unknown kind 17\nBTF: idx: 71567, Unknown kind 17\nBTF: idx: 71570, Unknown kind 17\nBTF: idx: 71573, Unknown kind 17\nBTF: idx: 71586, Unknown kind 17\nBTF: idx: 71591, Unknown kind 17\nBTF: idx: 71594, Unknown kind 17\nBTF: idx: 71600, Unknown kind 17\nBTF: idx: 71603, Unknown kind 17\nBTF: idx: 71606, Unknown kind 17\nBTF: idx: 71692, Unknown kind 17\nBTF: idx: 71696, Unknown kind 17\nBTF: idx: 71701, Unknown kind 17\nBTF: idx: 71762, Unknown kind 17\nBTF: idx: 71764, Unknown kind 17\nBTF: idx: 71767, Unknown kind 17\nBTF: idx: 71769, Unknown kind 17\nBTF: idx: 71789, Unknown kind 17\nBTF: idx: 71792, Unknown kind 17\nBTF: idx: 72348, Unknown kind 17\nBTF: idx: 72391, Unknown kind 17\nBTF: idx: 72394, Unknown kind 17\nBTF: idx: 72397, Unknown kind 17\nBTF: idx: 72449, Unknown kind 17\nBTF: idx: 72464, Unknown kind 17\nBTF: idx: 72495, Unknown kind 17\nBTF: idx: 72507, Unknown kind 17\nBTF: idx: 72509, Unknown kind 17\nBTF: idx: 72531, Unknown kind 17\nBTF: idx: 72533, Unknown kind 17\nBTF: idx: 72681, Unknown kind 17\nBTF: idx: 72694, Unknown kind 17\nBTF: idx: 72697, Unknown kind 17\nBTF: idx: 72700, Unknown kind 17\nBTF: idx: 72702, Unknown kind 17\nBTF: idx: 72704, Unknown kind 17\nBTF: idx: 72707, Unknown kind 17\nBTF: idx: 72716, Unknown kind 17\nBTF: idx: 72773, Unknown kind 17\nBTF: idx: 72775, Unknown kind 17\nBTF: idx: 72790, Unknown kind 17\nBTF: idx: 72866, Unknown kind 17\nBTF: idx: 72869, Unknown kind 17\nBTF: idx: 72879, Unknown kind 17\nBTF: idx: 72907, Unknown kind 17\nBTF: idx: 72941, Unknown kind 17\nBTF: idx: 72952, Unknown kind 17\nBTF: idx: 73037, Unknown kind 17\nBTF: idx: 73040, Unknown kind 17\nBTF: idx: 73043, Unknown kind 17\nBTF: idx: 73047, Unknown kind 17\nBTF: idx: 73061, Unknown kind 17\nBTF: idx: 73117, Unknown kind 17\nBTF: idx: 73232, Unknown kind 17\nBTF: idx: 73235, Unknown kind 17\nBTF: idx: 73238, Unknown kind 17\nBTF: idx: 73252, Unknown kind 17\nBTF: idx: 73255, Unknown kind 17\nBTF: idx: 73264, Unknown kind 17\nBTF: idx: 73278, Unknown kind 17\nBTF: idx: 73281, Unknown kind 17\nBTF: idx: 73284, Unknown kind 17\nBTF: idx: 73297, Unknown kind 17\nBTF: idx: 77114, Unknown kind 17\nBTF: idx: 77121, Unknown kind 17\nBTF: idx: 81080, Unknown kind 17\nBTF: idx: 81082, Unknown kind 17\nBTF: idx: 81085, Unknown kind 17\nBTF: idx: 81087, Unknown kind 17\nBTF: idx: 81089, Unknown kind 17\nBTF: idx: 81092, Unknown kind 17\nBTF: idx: 130656, Unknown kind 17\nBTF: idx: 130917, Unknown kind 17\nBTF: idx: 130919, Unknown kind 17\nBTF: idx: 130921, Unknown kind 17\nBTF: idx: 130990, Unknown kind 17\n",
      "exit_code": 0,
      "timed_out": false,
      "output_truncated": false,
      "successful": true
    },
    "warnings": [
      "pahole emitted diagnostics: treat this report as partial and inspect stderr. Unsupported BTF kinds may require a newer pahole/libbpf; missing types or annotations are not proof of kernel absence."
    ],
    "limitations": [
      "Type metadata only: no live object values, kernel addresses, memory reads, pointer dereferencing or selected-PID task_struct lookup.",
      "Offsets vary with kernel build, configuration, compiler, architecture and layout randomization; they are not a stable ABI.",
      "Member annotations are preserved as printed by pahole. Nested types, unions and bitfields can overlap; do not sum member sizes. Unparsed lines remain in the full layout.",
      "Cacheline counts and boundaries in pahole output use the tool's rendering assumptions, not measured hardware cache topology.",
      "Source metadata is checked before/after, not an atomic content snapshot. One inspection at a time; each layout command is bounded to 5s, 1 MiB stdout and 32 KiB stderr; sources to 512 MiB."
    ]
  },
  "vm_area_struct": {
    "schema_version": 1,
    "type_name": "vm_area_struct",
    "captured_unix_ms": "1798034598091",
    "collector_kernel_release": "6.12.76-linuxkit",
    "collector_architecture": "aarch64",
    "tool_version": "v1.24",
    "source": {
      "path": "/sys/kernel/btf/vmlinux",
      "format": "btf",
      "file_bytes": "6334868",
      "device": "74",
      "inode": "643",
      "relationship_to_running_kernel": "Standard running-kernel BTF sysfs source in the collector's mount namespace; not an independent build-ID verification."
    },
    "size_bytes": "152",
    "members": [
      {
        "declaration": "long unsigned int vm_start;",
        "offset": "0",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "long unsigned int vm_end;",
        "offset": "8",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "0",
        "size_bytes": "16",
        "referenced_type": null
      },
      {
        "declaration": "struct callback_head vm_rcu;",
        "offset": "0",
        "size_bytes": "16",
        "referenced_type": "callback_head"
      },
      {
        "declaration": "};",
        "offset": "0",
        "size_bytes": "16",
        "referenced_type": null
      },
      {
        "declaration": "struct mm_struct *         vm_mm;",
        "offset": "16",
        "size_bytes": "8",
        "referenced_type": "mm_struct"
      },
      {
        "declaration": "pgprot_t                   vm_page_prot;",
        "offset": "24",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "const vm_flags_t   vm_flags;",
        "offset": "32",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "vm_flags_t         __vm_flags;",
        "offset": "32",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "};",
        "offset": "32",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "bool                       detached;",
        "offset": "40",
        "size_bytes": "1",
        "referenced_type": null
      },
      {
        "declaration": "int                        vm_lock_seq;",
        "offset": "44",
        "size_bytes": "4",
        "referenced_type": null
      },
      {
        "declaration": "struct vma_lock *          vm_lock;",
        "offset": "48",
        "size_bytes": "8",
        "referenced_type": "vma_lock"
      },
      {
        "declaration": "struct rb_node     rb;",
        "offset": "56",
        "size_bytes": "24",
        "referenced_type": "rb_node"
      },
      {
        "declaration": "long unsigned int  rb_subtree_last;",
        "offset": "80",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "} shared;",
        "offset": "56",
        "size_bytes": "32",
        "referenced_type": null
      },
      {
        "declaration": "struct list_head           anon_vma_chain;",
        "offset": "88",
        "size_bytes": "16",
        "referenced_type": "list_head"
      },
      {
        "declaration": "struct anon_vma *          anon_vma;",
        "offset": "104",
        "size_bytes": "8",
        "referenced_type": "anon_vma"
      },
      {
        "declaration": "const struct vm_operations_struct  * vm_ops;",
        "offset": "112",
        "size_bytes": "8",
        "referenced_type": "vm_operations_struct"
      },
      {
        "declaration": "long unsigned int          vm_pgoff;",
        "offset": "120",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct file *              vm_file;",
        "offset": "128",
        "size_bytes": "8",
        "referenced_type": "file"
      },
      {
        "declaration": "void *                     vm_private_data;",
        "offset": "136",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "atomic_long_t              swap_readahead_info;",
        "offset": "144",
        "size_bytes": "8",
        "referenced_type": null
      },
      {
        "declaration": "struct vm_userfaultfd_ctx  vm_userfaultfd_ctx;",
        "offset": "152",
        "size_bytes": "0",
        "referenced_type": "vm_userfaultfd_ctx"
      }
    ],
    "command": {
      "program": "/usr/bin/pahole",
      "args": [
        "--jobs=1",
        "-F",
        "btf",
        "-C",
        "vm_area_struct",
        "/sys/kernel/btf/vmlinux"
      ],
      "stdout": "struct vm_area_struct {\n\tunion {\n\t\tstruct {\n\t\t\tlong unsigned int vm_start;      /*     0     8 */\n\t\t\tlong unsigned int vm_end;        /*     8     8 */\n\t\t};                                       /*     0    16 */\n\t\tstruct callback_head vm_rcu;             /*     0    16 */\n\t};                                               /*     0    16 */\n\tstruct mm_struct *         vm_mm;                /*    16     8 */\n\tpgprot_t                   vm_page_prot;         /*    24     8 */\n\tunion {\n\t\tconst vm_flags_t   vm_flags;             /*    32     8 */\n\t\tvm_flags_t         __vm_flags;           /*    32     8 */\n\t};                                               /*    32     8 */\n\tbool                       detached;             /*    40     1 */\n\n\t/* XXX 3 bytes hole, try to pack */\n\n\tint                        vm_lock_seq;          /*    44     4 */\n\tstruct vma_lock *          vm_lock;              /*    48     8 */\n\tstruct {\n\t\tstruct rb_node     rb;                   /*    56    24 */\n\t\t/* --- cacheline 1 boundary (64 bytes) was 16 bytes ago --- */\n\t\tlong unsigned int  rb_subtree_last;      /*    80     8 */\n\t} shared;                                        /*    56    32 */\n\tstruct list_head           anon_vma_chain;       /*    88    16 */\n\tstruct anon_vma *          anon_vma;             /*   104     8 */\n\tconst struct vm_operations_struct  * vm_ops;     /*   112     8 */\n\tlong unsigned int          vm_pgoff;             /*   120     8 */\n\t/* --- cacheline 2 boundary (128 bytes) --- */\n\tstruct file *              vm_file;              /*   128     8 */\n\tvoid *                     vm_private_data;      /*   136     8 */\n\tatomic_long_t              swap_readahead_info;  /*   144     8 */\n\tstruct vm_userfaultfd_ctx  vm_userfaultfd_ctx;   /*   152     0 */\n\n\t/* size: 152, cachelines: 3, members: 16 */\n\t/* sum members: 149, holes: 1, sum holes: 3 */\n\t/* last cacheline: 24 bytes */\n};\n",
      "stderr": "BTF: idx: 70906, Unknown kind 17\nBTF: idx: 70909, Unknown kind 17\nBTF: idx: 70937, Unknown kind 17\nBTF: idx: 70940, Unknown kind 17\nBTF: idx: 70943, Unknown kind 17\nBTF: idx: 70952, Unknown kind 17\nBTF: idx: 70964, Unknown kind 17\nBTF: idx: 71005, Unknown kind 17\nBTF: idx: 71040, Unknown kind 17\nBTF: idx: 71043, Unknown kind 17\nBTF: idx: 71046, Unknown kind 17\nBTF: idx: 71049, Unknown kind 17\nBTF: idx: 71052, Unknown kind 17\nBTF: idx: 71055, Unknown kind 17\nBTF: idx: 71058, Unknown kind 17\nBTF: idx: 71061, Unknown kind 17\nBTF: idx: 71064, Unknown kind 17\nBTF: idx: 71067, Unknown kind 17\nBTF: idx: 71069, Unknown kind 17\nBTF: idx: 71071, Unknown kind 17\nBTF: idx: 71073, Unknown kind 17\nBTF: idx: 71075, Unknown kind 17\nBTF: idx: 71077, Unknown kind 17\nBTF: idx: 71080, Unknown kind 17\nBTF: idx: 71082, Unknown kind 17\nBTF: idx: 71086, Unknown kind 17\nBTF: idx: 71088, Unknown kind 17\nBTF: idx: 71090, Unknown kind 17\nBTF: idx: 71093, Unknown kind 17\nBTF: idx: 71095, Unknown kind 17\nBTF: idx: 71098, Unknown kind 17\nBTF: idx: 71100, Unknown kind 17\nBTF: idx: 71102, Unknown kind 17\nBTF: idx: 71107, Unknown kind 17\nBTF: idx: 71110, Unknown kind 17\nBTF: idx: 71113, Unknown kind 17\nBTF: idx: 71118, Unknown kind 17\nBTF: idx: 71120, Unknown kind 17\nBTF: idx: 71150, Unknown kind 17\nBTF: idx: 71153, Unknown kind 17\nBTF: idx: 71156, Unknown kind 17\nBTF: idx: 71159, Unknown kind 17\nBTF: idx: 71162, Unknown kind 17\nBTF: idx: 71165, Unknown kind 17\nBTF: idx: 71168, Unknown kind 17\nBTF: idx: 71219, Unknown kind 17\nBTF: idx: 71224, Unknown kind 17\nBTF: idx: 71231, Unknown kind 17\nBTF: idx: 71236, Unknown kind 17\nBTF: idx: 71241, Unknown kind 17\nBTF: idx: 71243, Unknown kind 17\nBTF: idx: 71251, Unknown kind 17\nBTF: idx: 71254, Unknown kind 17\nBTF: idx: 71256, Unknown kind 17\nBTF: idx: 71290, Unknown kind 17\nBTF: idx: 71361, Unknown kind 17\nBTF: idx: 71365, Unknown kind 17\nBTF: idx: 71426, Unknown kind 17\nBTF: idx: 71479, Unknown kind 17\nBTF: idx: 71482, Unknown kind 17\nBTF: idx: 71485, Unknown kind 17\nBTF: idx: 71504, Unknown kind 17\nBTF: idx: 71507, Unknown kind 17\nBTF: idx: 71510, Unknown kind 17\nBTF: idx: 71513, Unknown kind 17\nBTF: idx: 71516, Unknown kind 17\nBTF: idx: 71519, Unknown kind 17\nBTF: idx: 71567, Unknown kind 17\nBTF: idx: 71570, Unknown kind 17\nBTF: idx: 71573, Unknown kind 17\nBTF: idx: 71586, Unknown kind 17\nBTF: idx: 71591, Unknown kind 17\nBTF: idx: 71594, Unknown kind 17\nBTF: idx: 71600, Unknown kind 17\nBTF: idx: 71603, Unknown kind 17\nBTF: idx: 71606, Unknown kind 17\nBTF: idx: 71692, Unknown kind 17\nBTF: idx: 71696, Unknown kind 17\nBTF: idx: 71701, Unknown kind 17\nBTF: idx: 71762, Unknown kind 17\nBTF: idx: 71764, Unknown kind 17\nBTF: idx: 71767, Unknown kind 17\nBTF: idx: 71769, Unknown kind 17\nBTF: idx: 71789, Unknown kind 17\nBTF: idx: 71792, Unknown kind 17\nBTF: idx: 72348, Unknown kind 17\nBTF: idx: 72391, Unknown kind 17\nBTF: idx: 72394, Unknown kind 17\nBTF: idx: 72397, Unknown kind 17\nBTF: idx: 72449, Unknown kind 17\nBTF: idx: 72464, Unknown kind 17\nBTF: idx: 72495, Unknown kind 17\nBTF: idx: 72507, Unknown kind 17\nBTF: idx: 72509, Unknown kind 17\nBTF: idx: 72531, Unknown kind 17\nBTF: idx: 72533, Unknown kind 17\nBTF: idx: 72681, Unknown kind 17\nBTF: idx: 72694, Unknown kind 17\nBTF: idx: 72697, Unknown kind 17\nBTF: idx: 72700, Unknown kind 17\nBTF: idx: 72702, Unknown kind 17\nBTF: idx: 72704, Unknown kind 17\nBTF: idx: 72707, Unknown kind 17\nBTF: idx: 72716, Unknown kind 17\nBTF: idx: 72773, Unknown kind 17\nBTF: idx: 72775, Unknown kind 17\nBTF: idx: 72790, Unknown kind 17\nBTF: idx: 72866, Unknown kind 17\nBTF: idx: 72869, Unknown kind 17\nBTF: idx: 72879, Unknown kind 17\nBTF: idx: 72907, Unknown kind 17\nBTF: idx: 72941, Unknown kind 17\nBTF: idx: 72952, Unknown kind 17\nBTF: idx: 73037, Unknown kind 17\nBTF: idx: 73040, Unknown kind 17\nBTF: idx: 73043, Unknown kind 17\nBTF: idx: 73047, Unknown kind 17\nBTF: idx: 73061, Unknown kind 17\nBTF: idx: 73117, Unknown kind 17\nBTF: idx: 73232, Unknown kind 17\nBTF: idx: 73235, Unknown kind 17\nBTF: idx: 73238, Unknown kind 17\nBTF: idx: 73252, Unknown kind 17\nBTF: idx: 73255, Unknown kind 17\nBTF: idx: 73264, Unknown kind 17\nBTF: idx: 73278, Unknown kind 17\nBTF: idx: 73281, Unknown kind 17\nBTF: idx: 73284, Unknown kind 17\nBTF: idx: 73297, Unknown kind 17\nBTF: idx: 77114, Unknown kind 17\nBTF: idx: 77121, Unknown kind 17\nBTF: idx: 81080, Unknown kind 17\nBTF: idx: 81082, Unknown kind 17\nBTF: idx: 81085, Unknown kind 17\nBTF: idx: 81087, Unknown kind 17\nBTF: idx: 81089, Unknown kind 17\nBTF: idx: 81092, Unknown kind 17\nBTF: idx: 130656, Unknown kind 17\nBTF: idx: 130917, Unknown kind 17\nBTF: idx: 130919, Unknown kind 17\nBTF: idx: 130921, Unknown kind 17\nBTF: idx: 130990, Unknown kind 17\n",
      "exit_code": 0,
      "timed_out": false,
      "output_truncated": false,
      "successful": true
    },
    "warnings": [
      "pahole emitted diagnostics: treat this report as partial and inspect stderr. Unsupported BTF kinds may require a newer pahole/libbpf; missing types or annotations are not proof of kernel absence."
    ],
    "limitations": [
      "Type metadata only: no live object values, kernel addresses, memory reads, pointer dereferencing or selected-PID task_struct lookup.",
      "Offsets vary with kernel build, configuration, compiler, architecture and layout randomization; they are not a stable ABI.",
      "Member annotations are preserved as printed by pahole. Nested types, unions and bitfields can overlap; do not sum member sizes. Unparsed lines remain in the full layout.",
      "Cacheline counts and boundaries in pahole output use the tool's rendering assumptions, not measured hardware cache topology.",
      "Source metadata is checked before/after, not an atomic content snapshot. One inspection at a time; each layout command is bounded to 5s, 1 MiB stdout and 32 KiB stderr; sources to 512 MiB."
    ]
  }
};
